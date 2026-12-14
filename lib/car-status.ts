import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { todayInput } from "@/lib/dates";
import { bangkokDay } from "@/lib/overview";
import { can } from "@/lib/permissions";
import { listOpenVisits } from "@/lib/visits";
import { countWork } from "@/lib/work";

/**
 * A car's status (สถานะรถ), as the fleet's owner asked to see it: still being
 * repaired, or finished.
 *
 * Nothing new is recorded for it. A Visit is still only open or closed
 * (CONTEXT.md: Visit), and nobody marks work as finished; the status is read
 * from what staff already record:
 *
 * - WAITING: the Visit is open and no work is recorded on it yet;
 * - REPAIRING: open, with work recorded;
 * - WAITING_PARTS: open, with a Parts Requisition the parts room has not
 *   handed over yet;
 * - DONE: the Clerk closed the Visit with its Repair Bill;
 * - NO_REPAIR: closed because the car left without a repair.
 *
 * So "finished" means the Visit is closed. A car whose repair is finished
 * but whose Visit is still open reads as REPAIRING: the record cannot tell
 * those apart, and making it would be a new step for staff.
 */
export const CAR_STATUSES = ["WAITING", "REPAIRING", "WAITING_PARTS", "DONE", "NO_REPAIR"] as const;
export type CarStatus = (typeof CAR_STATUSES)[number];

export function carStatus(visit: {
  closedAt: Date | null;
  noRepairReason?: string | null;
  workCount: number;
  partsWaiting: number;
}): CarStatus {
  if (visit.closedAt) return visit.noRepairReason ? "NO_REPAIR" : "DONE";
  if (visit.partsWaiting > 0) return "WAITING_PARTS";
  return visit.workCount > 0 ? "REPAIRING" : "WAITING";
}

/** Bangkok has no daylight saving: its day starts at 17:00 UTC the day before. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const bangkokDayIndex = (at: Date) => Math.floor((at.getTime() + BANGKOK_OFFSET_MS) / DAY_MS);

/** How many nights a car has been in: 0 for one that came in today, by the Bangkok calendar. */
export function daysIn(openedAt: Date, now: Date = new Date()): number {
  return Math.max(bangkokDayIndex(now) - bangkokDayIndex(openedAt), 0);
}

/**
 * What the status of these open Visits is read from: how many pieces of work
 * each has, and how many of its Parts Requisitions still wait in the parts
 * room. Through the person's own client, so only Visits they can see.
 */
export async function statusFacts(db: StaffDb, visitIds: string[]) {
  const facts = new Map<string, { workCount: number; partsWaiting: number }>();
  if (visitIds.length === 0) return facts;
  // One after another: the local dev database mixes up simultaneous queries.
  const work = await countWork(db, visitIds);
  const waiting = await db.partsRequisition.groupBy({
    by: ["visitId"],
    where: { visitId: { in: visitIds }, status: "WAITING" },
    _count: { _all: true },
  });
  const parts = new Map(waiting.map((row) => [row.visitId, row._count._all]));
  for (const id of visitIds) facts.set(id, { workCount: work.get(id) ?? 0, partsWaiting: parts.get(id) ?? 0 });
  return facts;
}

/** The open Visits this person may see, oldest first, each with its status and its days in. */
export async function openVisitsWithStatus(db: StaffDb, now: Date = new Date()) {
  const visits = await listOpenVisits(db);
  const facts = await statusFacts(
    db,
    visits.map((visit) => visit.id),
  );
  return visits.map((visit) => {
    const fact = facts.get(visit.id) ?? { workCount: 0, partsWaiting: 0 };
    return {
      ...visit,
      ...fact,
      status: carStatus({ closedAt: null, ...fact }),
      days: daysIn(visit.openedAt, now),
    };
  });
}

export type OpenVisitWithStatus = Awaited<ReturnType<typeof openVisitsWithStatus>>[number];

/**
 * The Manager's status board: every car in the workshop now, at every
 * Branch, and the cars that left today (a Bangkok day), newest first.
 */
export async function statusBoard(actor: Actor, now: Date = new Date()) {
  if (!can(actor.role, "status.view")) throw new AccessError(`a ${actor.role} has no status board`);
  const db = forStaff(actor);
  const inWorkshop = await openVisitsWithStatus(db, now);
  const today = bangkokDay(todayInput(now))!;
  const closed = await db.visit.findMany({
    where: { closedAt: { gte: today.start, lt: today.end } },
    orderBy: [{ closedAt: "desc" }, { number: "desc" }],
    select: {
      id: true,
      number: true,
      branchId: true,
      closedAt: true,
      noRepairReason: true,
      car: { select: { plate: true, brand: true } },
    },
  });
  // Read directly, as in listOpenVisits().
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const names = new Map(branches.map((branch) => [branch.id, branch.name]));
  const leftToday = closed.map(({ noRepairReason, ...visit }) => ({
    ...visit,
    closedAt: visit.closedAt!,
    branchName: names.get(visit.branchId) ?? "",
    status: carStatus({ closedAt: visit.closedAt, noRepairReason, workCount: 0, partsWaiting: 0 }),
  }));
  const count = (status: CarStatus) => inWorkshop.filter((visit) => visit.status === status).length;
  return {
    inWorkshop,
    leftToday,
    counts: {
      inWorkshop: inWorkshop.length,
      waitingParts: count("WAITING_PARTS"),
      doneToday: leftToday.filter((visit) => visit.status === "DONE").length,
    },
  };
}

export type StatusBoard = Awaited<ReturnType<typeof statusBoard>>;
