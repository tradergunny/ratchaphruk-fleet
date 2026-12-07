import { createHash, randomBytes } from "node:crypto";
import { forStaff, type Actor, type StaffDb } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { isCheckViolation, isUniqueViolation } from "@/lib/db-errors";
import { forWorkshop, type TenantDb } from "@/lib/tenant";

/**
 * A person's LINE linked to a car (issue 28; decisions 32 and 33; CONTEXT.md:
 * Driver, Contract Holder, Appointment).
 *
 * 1. Sales or the counter makes a one-time link for one person on one car:
 *    the car's Contract Holder or one of its regular Drivers. The link holds
 *    a long random secret; the database keeps only its hash.
 * 2. The person opens it in LINE. Its page (/line/link/...) opens a chat with
 *    the Workshop's LINE Official Account, with the secret already typed. The
 *    person sends it, and the LINE webhook calls redeemLineLink() with the LINE
 *    user it came from. That is the one way a link is used: nobody is linked
 *    without a link from staff, and the database refuses a row that skips it
 *    (prisma/migrations/*_line_links).
 * 3. From then on the row is the link. It works once and expires unused
 *    after LINK_LIFETIME_MS.
 *
 * The LINE contact belongs to the person, not the car: when the Contract
 * Holder changes, or a regular Driver is removed, their link to that car
 * ends (lib/cars.ts). carsForLineUser() also checks who holds or drives the
 * car NOW, so the old Contract Holder cannot act for it even if their link
 * were somehow still standing.
 */

/** How long a link works before it is used. */
export const LINK_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** 144 random bits, base64url: 24 characters, typed into LINE for the person. */
export const mintLinkToken = () => randomBytes(18).toString("base64url");

export const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** What a link's secret looks like, wherever it is found. */
const TOKEN = /^[A-Za-z0-9_-]{24}$/;

export type LineLinkError = "notFound" | "notLinkable";
export type LineLinkResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: LineLinkError };

/** The staff member at work, for links that name who made or ended them. */
export type LinkStaff = Actor & { staffId: string; name: string };

type Tx = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0] | Parameters<Parameters<StaffDb["$transaction"]>[0]>[0];

/** A standing link: used, and not unlinked. */
const STANDING = { usedAt: { not: null }, unlinkedAt: null } as const;

/** Is this person the car's Contract Holder now, or one of its regular Drivers? */
async function mayBeLinked(tx: Tx, carId: string, driverId: string): Promise<boolean> {
  // One after another: the local dev database mixes up simultaneous queries.
  const holder = await tx.contractPeriod.count({ where: { carId, driverId, endsOn: null } });
  if (holder > 0) return true;
  return (await tx.regularDriver.count({ where: { carId, driverId } })) > 0;
}

// ------------------------------------------------------------------- staff

/**
 * The people who may be linked to a car, each with their standing link, for
 * the LINE page of a car. Null when the car is not found.
 */
export async function linkablePeople(db: StaffDb, carId: string) {
  const car = await db.car.findUnique({
    where: { id: carId },
    select: {
      id: true,
      plate: true,
      province: true,
      contractPeriods: { where: { endsOn: null }, select: { driver: { select: { id: true, name: true } } } },
      regularDrivers: { orderBy: { createdAt: "asc" }, select: { driver: { select: { id: true, name: true } } } },
      lineLinks: { where: STANDING, select: { id: true, driverId: true, usedAt: true } },
    },
  });
  if (!car) return null;
  const people = [
    ...car.contractPeriods.map(({ driver }) => ({ ...driver, isHolder: true })),
    ...car.regularDrivers.map(({ driver }) => ({ ...driver, isHolder: false })),
  ].map((person) => {
    const link = car.lineLinks.find((row) => row.driverId === person.id);
    return { ...person, link: link ? { id: link.id, linkedAt: link.usedAt! } : null };
  });
  return { id: car.id, plate: car.plate, province: car.province, people };
}

/**
 * Sales or the counter makes a one-time link for one person on one car. The
 * secret is returned once, to be shown as a QR code or sent; it is never
 * stored or shown again.
 */
export async function createLineLink(
  staff: LinkStaff,
  carId: string,
  driverId: string,
  now = new Date(),
): Promise<LineLinkResult<{ token: string; expiresAt: Date }>> {
  const db = forStaff(staff);
  return db.$transaction(async (tx) => {
    const car = await tx.car.findUnique({ where: { id: carId }, select: { id: true } });
    if (!car) return { ok: false, error: "notFound" } as const;
    if (!(await mayBeLinked(tx, carId, driverId))) return { ok: false, error: "notLinkable" } as const;
    const token = mintLinkToken();
    const expiresAt = new Date(now.getTime() + LINK_LIFETIME_MS);
    await tx.lineLink.create({
      data: {
        workshopId: staff.workshopId,
        carId,
        driverId,
        tokenHash: hashLinkToken(token),
        createdByStaffId: staff.staffId,
        createdByName: staff.name,
        createdAt: now,
        expiresAt,
      },
    });
    return { ok: true as const, token, expiresAt };
  });
}

/** Staff unlink a person's LINE from a car. The record stays, without the LINE user. */
export async function unlinkLine(staff: LinkStaff, linkId: string): Promise<LineLinkResult> {
  const { count } = await forStaff(staff).lineLink.updateMany({
    where: { id: linkId, ...STANDING },
    data: { unlinkedAt: new Date(), unlinkedByName: staff.name, lineUserId: null },
  });
  return count === 1 ? { ok: true } : { ok: false, error: "notFound" };
}

/**
 * The person stopped being the car's Contract Holder or regular Driver: their
 * LINE no longer acts for that car. Called by lib/cars.ts inside the same
 * transaction as the change. No name is recorded: nobody unlinked them.
 */
export async function endLinksOfPerson(tx: Tx, carId: string, driverId: string) {
  await tx.lineLink.updateMany({
    where: { carId, driverId, ...STANDING },
    data: { unlinkedAt: new Date(), lineUserId: null },
  });
}

// ----------------------------------------------------------- the person's side

export type LinkState = "ready" | "used" | "expired" | "unknown" | "notAllowed";

type FoundLink = {
  id: string;
  workshopId: string;
  carId: string;
  driverId: string;
  expiresAt: Date;
  usedAt: Date | null;
  car: { plate: string };
};

/**
 * The link a secret belongs to, in any Workshop, or null.
 *
 * Nobody is signed in when a link is opened, so this is ONE unscoped read by
 * the secret's hash, which is unique across Workshops, as lib/tablet.ts does
 * for a Tablet. Everything after it goes through forWorkshop().
 */
async function findByToken(token: string): Promise<FoundLink | null> {
  if (!TOKEN.test(token)) return null;
  return prismaUnscoped.lineLink.findUnique({
    where: { tokenHash: hashLinkToken(token) },
    select: {
      id: true,
      workshopId: true,
      carId: true,
      driverId: true,
      expiresAt: true,
      usedAt: true,
      car: { select: { plate: true } },
    },
  });
}

/**
 * What the link's page tells the person, before they send it in LINE. It
 * changes nothing. Only the plate is shown, never a name.
 */
export async function lineLinkState(token: string, now = new Date()): Promise<{ state: LinkState; plate?: string }> {
  const link = await findByToken(token);
  if (!link) return { state: "unknown" };
  if (link.usedAt) return { state: "used" };
  if (link.expiresAt <= now) return { state: "expired" };
  const db = forWorkshop(link.workshopId);
  if (!(await mayBeLinked(db, link.carId, link.driverId))) return { state: "notAllowed" };
  return { state: "ready", plate: link.car.plate };
}

export type UseResult =
  | { ok: true; plate: string }
  | { ok: false; reason: Exclude<LinkState, "ready"> | "lineTaken" };

/** Rolls a redemption back when its link was used by another request meanwhile. */
class UsedMeanwhile extends Error {}

/**
 * The LINE webhook received a link's secret from `lineUserId`: link that LINE
 * user to the car, once. Refused when the link is unknown, used or expired,
 * when the person is no longer the car's Contract Holder or regular Driver,
 * and when this LINE account already stands for someone else in the Workshop.
 *
 * A deliberate write with the Workshop-wide client: nobody is signed in on a
 * webhook. It writes only this one link, and a link this person had to the
 * same car before, which the new one replaces.
 */
export async function redeemLineLink(token: string, lineUserId: string, now = new Date()): Promise<UseResult> {
  if (!lineUserId) return { ok: false, reason: "unknown" };
  const link = await findByToken(token);
  if (!link) return { ok: false, reason: "unknown" };
  if (link.usedAt) return { ok: false, reason: "used" };
  if (link.expiresAt <= now) return { ok: false, reason: "expired" };

  const db = forWorkshop(link.workshopId);
  try {
    return await db.$transaction(async (tx) => {
      if (!(await mayBeLinked(tx, link.carId, link.driverId))) return { ok: false, reason: "notAllowed" } as const;
      const other = await tx.lineLink.count({
        where: { lineUserId, ...STANDING, driverId: { not: link.driverId } },
      });
      if (other > 0) return { ok: false, reason: "lineTaken" } as const;
      // A new link for the same person and car replaces the old one, as when
      // the person changed phones.
      await tx.lineLink.updateMany({
        where: { carId: link.carId, driverId: link.driverId, ...STANDING, id: { not: link.id } },
        data: { unlinkedAt: now, lineUserId: null },
      });
      // Only while it is still unused and unexpired: a second message with
      // the same secret, even at the same moment, changes nothing.
      const { count } = await tx.lineLink.updateMany({
        where: { id: link.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now, lineUserId },
      });
      // Used meanwhile: throw, so the unlinking above rolls back with it.
      if (count !== 1) throw new UsedMeanwhile();
      return { ok: true as const, plate: link.car.plate };
    });
  } catch (error) {
    if (error instanceof UsedMeanwhile) return { ok: false, reason: "used" };
    // The database's own rules, for requests that overlapped: this LINE
    // account was linked as someone else meanwhile (the line_links_one_account
    // trigger), or the same secret was used meanwhile.
    if (isUniqueViolation(error) || isCheckViolation(error)) {
      const other = await db.lineLink.count({
        where: { lineUserId, ...STANDING, driverId: { not: link.driverId } },
      });
      return { ok: false, reason: other > 0 ? "lineTaken" : "used" };
    }
    throw error;
  }
}

/**
 * The cars a LINE user may act for now: those with a standing link to them
 * whose person is still the car's Contract Holder or one of its regular
 * Drivers. For the LINE side of Appointments (release 3).
 *
 * The Workshop-wide client: a message from LINE has nobody signed in.
 */
export async function carsForLineUser(workshopId: string, lineUserId: string) {
  if (!lineUserId) return [];
  const db = forWorkshop(workshopId);
  const links = await db.lineLink.findMany({
    where: { lineUserId, ...STANDING },
    select: { carId: true, driverId: true, car: { select: { plate: true } } },
  });
  const cars: { carId: string; plate: string; driverId: string }[] = [];
  for (const link of links) {
    if (await mayBeLinked(db, link.carId, link.driverId)) {
      cars.push({ carId: link.carId, plate: link.car.plate, driverId: link.driverId });
    }
  }
  return cars;
}

/** The secret in a message typed into LINE: "#" and the 24 characters after it. */
export function tokenInMessage(text: string): string | null {
  const match = /#([A-Za-z0-9_-]{24})(?![A-Za-z0-9_-])/.exec(text);
  return match ? match[1]! : null;
}

/**
 * The LINE user who stands for this person on this car now, or null: a
 * standing link, and the person is still the car's Contract Holder or one of
 * its regular Drivers. For sending an Appointment's invitation (issue 29).
 *
 * The Workshop-wide client on purpose: the LINE user is a secret that
 * forStaff() removes from every answer, and only the sending needs it.
 */
export async function lineUserFor(workshopId: string, carId: string, driverId: string): Promise<string | null> {
  const db = forWorkshop(workshopId);
  const link = await db.lineLink.findFirst({
    where: { carId, driverId, ...STANDING, lineUserId: { not: null } },
    orderBy: { usedAt: "desc" },
    select: { lineUserId: true },
  });
  if (!link?.lineUserId) return null;
  return (await mayBeLinked(db, carId, driverId)) ? link.lineUserId : null;
}
