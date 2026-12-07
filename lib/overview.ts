import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { parseDateInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { describe, HEAD } from "@/lib/requisitions";

/**
 * The Manager's Daily Overview (issue 20, decision 35; CONTEXT.md: Daily
 * Overview): one day at one Branch, read instead of the Excel file staff
 * type by hand.
 *
 * Only parts handed over AND signed for count as used (decision 26), on the
 * day the Mechanic signed. Each is costed at its Parts List price; a typed
 * part not on the list has no price and is counted apart. Everything is read
 * through the Manager's own client, which sees every Branch and every price.
 */

/** Bangkok has no daylight saving: its day starts at 17:00 UTC the day before. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A Bangkok calendar day ("2026-12-07") as the instants it starts and ends. */
export function bangkokDay(day: string): { start: Date; end: Date } | null {
  const midnightUtc = parseDateInput(day);
  if (!midnightUtc) return null;
  const start = new Date(midnightUtc.getTime() - BANGKOK_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** One part handed out and signed for that day. */
export type UsedPart = {
  requisitionId: string;
  branchId: string;
  /** When the Mechanic signed: the day it counts on. */
  signedAt: Date;
  plate: string | null;
  visitNumber: number | null;
  workTitle: string | null;
  /** Who signed for it; two Mechanics may share a name. */
  mechanicId: string;
  mechanicName: string;
  /** The Storekeeper who handed it over. */
  storekeeperName: string;
  partId: string | null;
  partName: string;
  quantity: number;
  /** What the Mechanic asked for on that row, which the parts room may have changed. */
  askedName: string;
  askedQuantity: number;
  /** Null for a typed part not on the Parts List. */
  unitSatang: number | null;
  totalSatang: number | null;
};

/**
 * Every part handed over and signed for in `where` (a Branch or all of them,
 * and a span of signing times), in the order signed, then as listed on each
 * requisition. Each is costed at its Parts List price. The Daily Overview and
 * the parts file (lib/parts-file.ts) both read this, so they always agree.
 */
export async function signedParts(
  db: StaffDb,
  where: { branchId?: string; signedAt: { gte: Date; lt: Date } },
): Promise<UsedPart[]> {
  const signed = await describe(
    db,
    await db.partsRequisition.findMany({
      where: { ...where, status: "SIGNED" },
      orderBy: [{ signedAt: "asc" }, { id: "asc" }],
      select: HEAD,
    }),
  );
  const partIds = [
    ...new Set(signed.flatMap((r) => r.lines.flatMap((line) => (line.givenPartId ? [line.givenPartId] : [])))),
  ];
  // One after another: the local dev database mixes up simultaneous queries.
  const prices = partIds.length
    ? await db.part.findMany({ where: { id: { in: partIds } }, select: { id: true, priceSatang: true } })
    : [];
  const priceOf = new Map(prices.map((part) => [part.id, part.priceSatang as number]));

  return signed.flatMap((requisition) =>
    requisition.lines.flatMap((line) => {
      // Only what was handed over and signed for; an unavailable part is not used.
      if (!line.givenQuantity || !line.givenName) return [];
      const unit = line.givenPartId ? (priceOf.get(line.givenPartId) ?? null) : null;
      return [
        {
          requisitionId: requisition.id,
          branchId: requisition.branchId,
          signedAt: requisition.signedAt!,
          plate: requisition.plate,
          visitNumber: requisition.visitNumber,
          workTitle: requisition.workTitle,
          mechanicId: requisition.receivedByStaffId ?? "",
          mechanicName: requisition.receivedByName ?? "",
          storekeeperName: requisition.handedOverByName ?? "",
          partId: line.givenPartId,
          partName: line.givenName,
          quantity: line.givenQuantity,
          askedName: line.name,
          askedQuantity: line.quantity,
          unitSatang: unit,
          totalSatang: unit == null ? null : unit * line.givenQuantity,
        },
      ];
    }),
  );
}

export type PartGroup = { key: string; label: string | null; quantity: number; totalSatang: number; unpriced: number };

function group(rows: UsedPart[], keyOf: (row: UsedPart) => string, labelOf: (row: UsedPart) => string | null) {
  const groups = new Map<string, PartGroup>();
  for (const row of rows) {
    const key = keyOf(row);
    const entry = groups.get(key) ?? { key, label: labelOf(row), quantity: 0, totalSatang: 0, unpriced: 0 };
    entry.quantity += row.quantity;
    if (row.totalSatang == null) entry.unpriced += 1;
    else entry.totalSatang += row.totalSatang;
    groups.set(key, entry);
  }
  return [...groups.values()];
}

/** The Branches a Manager can choose between, open ones first. */
export async function overviewBranches(manager: Actor) {
  assertManager(manager);
  return forStaff(manager).branch.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, active: true },
  });
}

function assertManager(actor: Actor) {
  if (!can(actor.role, "overview.view")) throw new AccessError(`a ${actor.role} cannot open the Daily Overview`);
}

/** Everything the Daily Overview shows for one Branch and one Bangkok day. */
export async function dailyOverview(manager: Actor, branchId: string, day: string) {
  assertManager(manager);
  const range = bangkokDay(day);
  if (!range) return null;
  const db = forStaff(manager);
  const within = { gte: range.start, lt: range.end };

  // One after another: the local dev database mixes up simultaneous queries.
  const carsIn = await db.visit.findMany({
    where: { branchId, openedAt: within },
    orderBy: { openedAt: "asc" },
    select: { id: true, number: true, openedAt: true, symptom: true, car: { select: { plate: true } } },
  });
  // Visits the Clerk closed that day (lib/closing.ts).
  const carsDone = await db.visit.findMany({
    where: { branchId, closedAt: within },
    orderBy: { closedAt: "asc" },
    select: { id: true, number: true, closedAt: true, car: { select: { plate: true } } },
  });

  const parts = await signedParts(db, { branchId, signedAt: within });

  const waiting = await describe(
    db,
    await db.partsRequisition.findMany({
      where: { branchId, status: { in: ["WAITING", "HANDED_OVER"] }, createdAt: { lt: range.end } },
      orderBy: { createdAt: "asc" },
      select: HEAD,
    }),
  );

  return {
    carsIn,
    carsDone,
    parts,
    totalSatang: parts.reduce((sum, row) => sum + (row.totalSatang ?? 0), 0),
    unpriced: parts.filter((row) => row.totalSatang == null).length,
    byCar: group(
      parts,
      (row) => row.plate ?? "",
      (row) => row.plate,
    ),
    byMechanic: group(
      parts,
      (row) => row.mechanicId,
      (row) => row.mechanicName,
    ),
    waiting,
  };
}

export type DailyOverview = NonNullable<Awaited<ReturnType<typeof dailyOverview>>>;
