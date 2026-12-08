import { AccessError, forStaff, type Actor } from "@/lib/access";
import { visitBills } from "@/lib/closing";
import { todayInput } from "@/lib/dates";
import type { Payer } from "@/lib/generated/prisma/enums";
import { exportRange } from "@/lib/office";
import { can } from "@/lib/permissions";

/**
 * The revenue report (issue 34, decision 37; ruled by the founder
 * 2026-12-08): what the Visits closed in a date range charged, and what their
 * parts cost.
 *
 * - Revenue is what the closed Visits charged, by the day each closed
 *   (Bangkok days), split by Payer and shown side by side: what Contract
 *   Holders are charged, and what the Cooperative pays. Each is the work
 *   prices plus the part prices fixed at closing (lib/closing.ts).
 * - Cost is the parts on those same Repair Bills at the Parts List price
 *   fixed at closing, whoever pays for them. There is no purchase cost and
 *   no labour cost: neither is recorded.
 * - What is left is revenue minus that cost. Parts are charged at the price
 *   they are costed at, so today it equals the work prices.
 * - A Visit that is open, or was reopened and not closed again, is not in
 *   it. A Visit closed without a repair counts as a closed Visit and charges
 *   nothing. A typed part not on the Parts List has no price: it adds
 *   nothing to either side and is counted apart.
 * - It reports what was charged, never what was paid: payments stay in the
 *   cooperative's own program (CONTEXT.md: Repair Bill).
 *
 * The Manager and the Clerk read it, each through their own client: a Clerk's
 * reaches only their own Branch, so their report is their Branch's.
 *
 * PROVISIONAL (2026-12-09): the workshop has not yet said which reports it
 * wants, so the same Visits are added up three ways, by day, by month and by
 * car, and can be downloaded (lib/reports-file.ts). What is still to ask is
 * in docs/milestones/M9-reports-questions.md.
 */

/** What one Payer is charged: work, parts, and both. */
export type PayerRevenue = { workSatang: number; partsSatang: number; totalSatang: number };

export type ReportFigures = {
  /** Closed Visits, those closed without a repair included. */
  visits: number;
  /** Of those, the ones closed without a repair. */
  withoutRepair: number;
  contractHolder: PayerRevenue;
  cooperative: PayerRevenue;
  /** Both Payers together. */
  revenueSatang: number;
  /** The parts on those Repair Bills at the Parts List price, whoever pays. */
  partsCostSatang: number;
  /** Revenue minus the parts cost. */
  leftSatang: number;
  /** Parts not on the Parts List: no price, so in neither revenue nor cost. */
  unpricedParts: number;
};

export type ReportDay = ReportFigures & { day: string };
/** A calendar month in Bangkok, "2026-12": only its days inside the range. */
export type ReportMonth = ReportFigures & { month: string };
export type ReportCar = ReportFigures & { carId: string; plate: string };

const empty = (): ReportFigures => ({
  visits: 0,
  withoutRepair: 0,
  contractHolder: { workSatang: 0, partsSatang: 0, totalSatang: 0 },
  cooperative: { workSatang: 0, partsSatang: 0, totalSatang: 0 },
  revenueSatang: 0,
  partsCostSatang: 0,
  leftSatang: 0,
  unpricedParts: 0,
});

/** How many Visits' bills are read at a time. */
const CHUNK = 500;

function assertMay(actor: Actor) {
  if (!can(actor.role, "reports.view")) throw new AccessError(`a ${actor.role} cannot open the reports`);
}

/** The Branches a Manager can narrow the report to. A Clerk has only their own. */
export async function reportBranches(actor: Actor) {
  assertMay(actor);
  return forStaff(actor).branch.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, active: true },
  });
}

/**
 * The report for the Visits closed from `from` to `to` (Bangkok days,
 * "2026-12-01"), as one total and the same Visits added up three ways: a row
 * per day that closed a Visit and a row per month, newest first, and a row
 * per car, the car charged the most first. A Manager may name one Branch;
 * without it the report covers every Branch. Null when the range is not
 * valid (lib/office.ts exportRange).
 */
export async function revenueReport(actor: Actor, from: string, to: string, branchId?: string) {
  assertMay(actor);
  const range = exportRange(from, to);
  if (!range) return null;
  const db = forStaff(actor);
  const visits = await db.visit.findMany({
    where: {
      closedAt: { gte: range.start, lt: range.end },
      // A Clerk's client already keeps to their Branch; only a Manager chooses one.
      ...(actor.branchId == null && branchId ? { branchId } : {}),
    },
    orderBy: [{ closedAt: "desc" }, { number: "desc" }],
    select: { id: true, closedAt: true, noRepairReason: true, car: { select: { id: true, plate: true } } },
  });

  const total = empty();
  const days = new Map<string, ReportDay>();
  const months = new Map<string, ReportMonth>();
  const cars = new Map<string, ReportCar>();
  // One chunk after another: the local dev database mixes up simultaneous queries.
  for (let at = 0; at < visits.length; at += CHUNK) {
    const chunk = visits.slice(at, at + CHUNK);
    const bills = await visitBills(db, chunk.map((visit) => visit.id));
    for (const visit of chunk) {
      const bill = bills.get(visit.id);
      // Reopened between the two reads: no longer a closed Visit.
      if (!bill || !bill.closed) continue;
      const day = todayInput(visit.closedAt!);
      const row = days.get(day) ?? { day, ...empty() };
      days.set(day, row);
      const month = day.slice(0, 7);
      const monthRow = months.get(month) ?? { month, ...empty() };
      months.set(month, monthRow);
      const carRow = cars.get(visit.car.id) ?? { carId: visit.car.id, plate: visit.car.plate, ...empty() };
      cars.set(visit.car.id, carRow);
      for (const figures of [total, row, monthRow, carRow]) {
        figures.visits += 1;
        if (visit.noRepairReason != null) figures.withoutRepair += 1;
        for (const item of bill.items) {
          charge(figures, item.payer, "workSatang", item.priceSatang);
          for (const part of item.parts) {
            if (part.totalSatang == null) figures.unpricedParts += 1;
            else figures.partsCostSatang += part.totalSatang;
            charge(figures, part.payer, "partsSatang", part.totalSatang);
          }
        }
      }
    }
  }
  for (const figures of [total, ...days.values(), ...months.values(), ...cars.values()]) {
    figures.revenueSatang = figures.contractHolder.totalSatang + figures.cooperative.totalSatang;
    figures.leftSatang = figures.revenueSatang - figures.partsCostSatang;
  }
  return {
    total,
    days: [...days.values()],
    months: [...months.values()],
    cars: [...cars.values()].sort((a, b) => b.revenueSatang - a.revenueSatang || a.plate.localeCompare(b.plate, "th")),
  };
}

function charge(figures: ReportFigures, payer: Payer, kind: "workSatang" | "partsSatang", amount: number | null) {
  if (amount == null) return;
  const side = payer === "CONTRACT_HOLDER" ? figures.contractHolder : figures.cooperative;
  side[kind] += amount;
  side.totalSatang += amount;
}

export type RevenueReport = NonNullable<Awaited<ReturnType<typeof revenueReport>>>;
