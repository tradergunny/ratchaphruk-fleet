import { AccessError, forStaff, type Actor } from "@/lib/access";
import { parseDateInput } from "@/lib/dates";
import { bangkokDay } from "@/lib/overview";
import { can, type Permission } from "@/lib/permissions";

/**
 * What the Manager needs once Visits are being closed (issue 27, decisions
 * 6, 7, 10 and 19), beyond the Daily Overview:
 *
 * - the Contract Mismatches still to settle (CONTEXT.md: Contract Holder);
 * - the prices the counter changed, with who changed each and from what;
 * - the closed Visits of a date range, for the office's file
 *   (lib/office-file.ts).
 *
 * All of it is the Manager's alone. Each function checks the role first, and
 * reads through the Manager's own client, which reaches every Branch and
 * every price. A Clerk cannot read or settle a Contract Mismatch at the data
 * layer either (lib/access.ts).
 */

function assertMay(actor: Actor, permission: Permission) {
  if (!can(actor.role, permission)) throw new AccessError(`a ${actor.role} cannot use ${permission}`);
}

/**
 * Paused by the founder (2026-12-09): the Manager no longer sees or settles
 * Contract Mismatches. Opening a Visit still records one when it charges a
 * name other than the recorded Contract Holder's, so nothing is lost; no
 * screen shows them while this is true. Turning it back on also means
 * telling the counter again that the office is asked to check (messages:
 * visits.mismatchNote, visits.noHolderNote, work.mismatch).
 */
export const CONTRACT_MISMATCH_PAUSED = true;

/** The most rows a list shows; the newest come first. */
export const LIST_LIMIT = 200;

/** Contract Mismatches not yet settled, oldest first: the office's to-do list. */
export async function openMismatches(manager: Actor) {
  assertMay(manager, "office.lists");
  return forStaff(manager).contractMismatch.findMany({
    where: { settledAt: null },
    orderBy: { createdAt: "asc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      createdAt: true,
      recordedName: true,
      chargedName: true,
      branch: { select: { name: true } },
      car: { select: { id: true, plate: true } },
      visit: { select: { id: true, number: true, closedAt: true } },
    },
  });
}

export type OpenMismatch = Awaited<ReturnType<typeof openMismatches>>[number];

/**
 * The office has settled a Contract Mismatch in its own program: it leaves
 * the list. The Visit keeps the name it charged (decision 6). Settling one
 * twice changes nothing.
 */
export async function settleMismatch(manager: Actor, id: string): Promise<{ ok: true } | { ok: false; error: "notFound" }> {
  assertMay(manager, "office.lists");
  const db = forStaff(manager);
  const found = await db.contractMismatch.findUnique({ where: { id }, select: { id: true } });
  if (!found) return { ok: false, error: "notFound" };
  await db.contractMismatch.updateMany({ where: { id, settledAt: null }, data: { settledAt: new Date() } });
  return { ok: true };
}

/**
 * Prices the counter changed (decision 10), newest first: the piece of work,
 * who changed it, from what amount, to what, and when. Taking the suggested
 * price is not a change (lib/closing.ts setWorkPrice).
 */
export async function changedPrices(manager: Actor) {
  assertMay(manager, "office.lists");
  const rows = await forStaff(manager).workItem.findMany({
    where: { priceChangedAt: { not: null } },
    orderBy: { priceChangedAt: "desc" },
    take: LIST_LIMIT,
    select: {
      id: true,
      title: true,
      priceSatang: true,
      priceChangedByName: true,
      priceChangedFromSatang: true,
      priceChangedAt: true,
      branch: { select: { name: true } },
      visit: { select: { id: true, number: true, car: { select: { plate: true } } } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    branchName: row.branch.name,
    visitId: row.visit.id,
    visitNumber: row.visit.number,
    plate: row.visit.car.plate,
    byName: row.priceChangedByName ?? "",
    fromSatang: row.priceChangedFromSatang as number | null,
    toSatang: row.priceSatang as number | null,
    at: row.priceChangedAt!,
  }));
}

export type ChangedPrice = Awaited<ReturnType<typeof changedPrices>>[number];

/** The longest range one file covers. */
export const MAX_EXPORT_DAYS = 366;

/** "2026-12-01".."2026-12-07" as the instants it covers, in Bangkok days, or null. */
export function exportRange(from: string, to: string): { start: Date; end: Date } | null {
  const first = bangkokDay(from);
  const last = bangkokDay(to);
  if (!first || !last || from > to) return null;
  const days = (parseDateInput(to)!.getTime() - parseDateInput(from)!.getTime()) / 86_400_000 + 1;
  if (days > MAX_EXPORT_DAYS) return null;
  return { start: first.start, end: last.end };
}

/**
 * The closed Visits of a date range (Bangkok days, by the day each closed)
 * that leave the Contract Holder something to pay, oldest first, at every
 * Branch or at the one asked for. The total kept at closing is already only what the Contract Holder
 * owes (decision 19), so Cooperative-paid work is not in it, and a Visit
 * with only Cooperative-paid work, or closed without a repair, owes nothing
 * and is left out.
 */
export async function officeVisits(manager: Actor, from: string, to: string, branchId?: string) {
  assertMay(manager, "office.export");
  const range = exportRange(from, to);
  if (!range) return null;
  const rows = await forStaff(manager).visit.findMany({
    where: { closedAt: { gte: range.start, lt: range.end }, totalSatang: { gt: 0 }, ...(branchId ? { branchId } : {}) },
    orderBy: [{ closedAt: "asc" }, { number: "asc" }],
    select: {
      id: true,
      number: true,
      closedAt: true,
      chargedName: true,
      totalSatang: true,
      branch: { select: { name: true } },
      car: { select: { plate: true, cooperative: { select: { name: true } } } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    closedAt: row.closedAt!,
    chargedName: row.chargedName,
    owedSatang: row.totalSatang as number,
    branchName: row.branch.name,
    plate: row.car.plate,
    cooperativeName: row.car.cooperative.name,
  }));
}

export type OfficeVisit = NonNullable<Awaited<ReturnType<typeof officeVisits>>>[number];
