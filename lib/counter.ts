import { AccessError, forStaff, type Actor } from "@/lib/access";
import { countPendingRequests } from "@/lib/appointment-requests";
import { todayInput } from "@/lib/dates";
import { bangkokDay } from "@/lib/overview";
import { can } from "@/lib/permissions";

/**
 * What the counter's right-hand cards show (DESIGN.md, the counter; chosen
 * by the founder 2026-12-08 as "to-do first"):
 *
 * - what waits on the counter: drivers' requests from LINE not yet answered,
 *   and Parts Requisitions still in the parts room, not yet signed for;
 * - how many Visits closed today (a Bangkok day), beside the cars still in
 *   the workshop;
 * - the latest Repair Bills: the newest closed Visits that had a repair, each
 *   with its first piece of work and what the Contract Holder owes.
 *
 * Read through the person's own client: a Clerk's reaches only their Branch,
 * a Manager's every Branch. Both see prices.
 */

/** How many Repair Bills the counter lists. */
export const LATEST_BILLS = 3;

export async function counterSummary(actor: Actor, now: Date = new Date()) {
  if (!can(actor.role, "counter.view")) throw new AccessError(`a ${actor.role} has no counter`);
  const db = forStaff(actor);
  const today = bangkokDay(todayInput(now))!;

  // One after another: the local dev database mixes up simultaneous queries.
  const requests = can(actor.role, "appointment.make") ? await countPendingRequests(db) : 0;
  const requisitions = await db.partsRequisition.count({ where: { status: { in: ["WAITING", "HANDED_OVER"] } } });
  const closedToday = await db.visit.count({ where: { closedAt: { gte: today.start, lt: today.end } } });
  const inWorkshop = await db.visit.count({ where: { closedAt: null } });

  const closed = await db.visit.findMany({
    where: { closedAt: { not: null }, noRepairReason: null },
    orderBy: [{ closedAt: "desc" }, { number: "desc" }],
    take: LATEST_BILLS,
    select: { id: true, number: true, closedAt: true, totalSatang: true, car: { select: { plate: true } } },
  });
  const work = closed.length
    ? await db.workItem.findMany({
        where: { visitId: { in: closed.map((visit) => visit.id) } },
        orderBy: { createdAt: "asc" },
        select: { visitId: true, title: true },
      })
    : [];
  const latestBills = closed.map((visit) => {
    const titles = work.filter((item) => item.visitId === visit.id).map((item) => item.title);
    return {
      id: visit.id,
      number: visit.number,
      closedAt: visit.closedAt!,
      plate: visit.car.plate,
      /** The first piece of work, and how many more there are. */
      firstWork: titles[0] ?? "",
      moreWork: Math.max(titles.length - 1, 0),
      /** What the Contract Holder owes: the bill's only total (decision 19). */
      owedSatang: (visit.totalSatang ?? 0) as number,
    };
  });

  return { requests, requisitions, closedToday, inWorkshop, latestBills };
}

export type CounterSummary = Awaited<ReturnType<typeof counterSummary>>;
