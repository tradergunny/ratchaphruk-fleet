import type { TenantDb } from "@/lib/tenant";

/**
 * Per-Workshop Visit numbers: 1001, 1002, ... Every Workshop numbers
 * independently from Workshop.visitSeq. Copied from AutomotiveOA's
 * lib/case-reference.ts (decision 39). It returns the bare number;
 * formatVisitNumber() is how screens show it, after the mockup ("V-1001").
 *
 * Concurrency-safe: the increment is one atomic UPDATE ... RETURNING on the
 * Workshop row, so parallel callers serialize on the row lock and each gets a
 * distinct number. Call it inside the transaction that creates the Visit: a
 * rolled-back transaction then rolls the counter back too, so numbers stay
 * gap-free.
 */
export async function allocateVisitNumber(
  db: Pick<TenantDb, "workshop">,
  workshopId: string,
): Promise<number> {
  const workshop = await db.workshop.update({
    where: { id: workshopId },
    data: { visitSeq: { increment: 1 } },
    select: { visitSeq: true },
  });
  return workshop.visitSeq;
}

/** How a Visit's number is shown: "V-1001". */
export function formatVisitNumber(number: number): string {
  return `V-${number}`;
}
