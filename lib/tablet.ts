import { createHash, randomBytes } from "node:crypto";
import { prismaUnscoped } from "@/lib/db";
import { PIN_ROLES } from "@/lib/permissions";
import { forWorkshop } from "@/lib/tenant";

/**
 * A Branch's shared Tablet (docs/adr/ADR-002).
 *
 * Mechanics and Storekeepers have no email or password. They tap their name
 * and type a PIN. A page that lists staff by name cannot be open to the
 * world, so that page only works in a browser a Manager or a Clerk has set up
 * as a Tablet: setting it up stores a long random secret in a cookie, and
 * only the secret's hash in the database. Revoking the Tablet, from any
 * computer, turns that browser back into an ordinary one.
 */

export const TABLET_COOKIE = "fleet_tablet";
/** A Tablet stays set up for a year unless revoked. */
export const TABLET_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** 256 random bits, base64url. Shown to nobody; lives only in the cookie. */
export const mintTabletToken = () => randomBytes(32).toString("base64url");

export const hashTabletToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export type PairedTablet = {
  id: string;
  name: string;
  workshopId: string;
  branchId: string;
  branchName: string;
  workshopName: string;
};

/**
 * Which Tablet is this browser? Null when the cookie is missing, unknown or
 * revoked, or its Branch is closed.
 *
 * This is one of the two places that read before a Workshop is known (the
 * other is login by email): exactly ONE unscoped read by the token's hash,
 * which is unique across Workshops. Everything after it goes through
 * forWorkshop().
 */
export async function resolveTablet(token: string | undefined): Promise<PairedTablet | null> {
  if (!token || token.length < 20) return null;
  const tablet = await prismaUnscoped.tablet.findUnique({
    where: { tokenHash: hashTabletToken(token) },
    select: {
      id: true,
      name: true,
      workshopId: true,
      branchId: true,
      revokedAt: true,
      branch: { select: { name: true, active: true } },
      workshop: { select: { name: true } },
    },
  });
  if (!tablet || tablet.revokedAt || !tablet.branch.active) return null;
  return {
    id: tablet.id,
    name: tablet.name,
    workshopId: tablet.workshopId,
    branchId: tablet.branchId,
    branchName: tablet.branch.name,
    workshopName: tablet.workshop.name,
  };
}

/**
 * The people who may sign in on this Tablet: the active Mechanics and
 * Storekeepers of its Branch who have a PIN. Names and roles only.
 *
 * Nobody is signed in when this runs, so it uses the Workshop-wide client and
 * narrows to the Tablet's own Branch by hand. This is the one list of staff
 * that is shown without a session, which is why it is this short.
 */
export async function tabletStaff(tablet: Pick<PairedTablet, "workshopId" | "branchId">) {
  return forWorkshop(tablet.workshopId).staff.findMany({
    where: {
      branchId: tablet.branchId,
      active: true,
      role: { in: [...PIN_ROLES] },
      pinHash: { not: null },
    },
    select: { id: true, name: true, role: true },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
}
