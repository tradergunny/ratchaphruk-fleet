import { AccessError, forStaff, type Actor } from "@/lib/access";
import { visitBill } from "@/lib/closing";
import { can } from "@/lib/permissions";

/**
 * The Repair Bill (issue 24; decisions 7, 14 and 19; CONTEXT.md: Repair
 * Bill): the statement that closes a Visit, printed in Thai for the driver.
 *
 * It exists only for a Visit closed with a bill: an open Visit has none yet,
 * and a car that left without a repair has none at all. It lists the car,
 * the Contract Holder the Visit charged, each piece of work with the parts
 * signed for under it and their prices, and marks what the Cooperative
 * pays. Its total is only what the Contract Holder owes.
 *
 * It states a cost, never a payment: nothing here records or shows whether
 * anything was paid. Official receipts stay in the cooperative's program.
 *
 * Everything is read through the person's own client, and only those who
 * see prices may print it.
 */
export async function repairBill(actor: Actor, visitId: string) {
  if (!can(actor.role, "bill.print")) throw new AccessError(`a ${actor.role} cannot print a Repair Bill`);
  const db = forStaff(actor);

  // One snapshot, so a Manager reopening the Visit meanwhile cannot mix the
  // old closing with an open, changing bill. One query after another: the
  // local dev database mixes up simultaneous queries.
  return db.$transaction(
    async (tx) => {
      const visit = await tx.visit.findUnique({
        where: { id: visitId },
        select: {
          number: true,
          branchId: true,
          mileageKm: true,
          chargedName: true,
          car: { select: { plate: true, province: true, cooperative: { select: { name: true } } } },
        },
      });
      if (!visit) return null;
      // Closed, its closer and its reason are read with the bill itself.
      const bill = await visitBill(tx, visitId);
      if (!bill || !bill.closed || bill.visit.noRepairReason != null) return null;
      const workshop = await tx.workshop.findUniqueOrThrow({ where: { id: actor.workshopId }, select: { name: true } });
      const branch = await tx.branch.findUnique({ where: { id: visit.branchId }, select: { name: true } });
      // A bill corrected after a Manager reopened the Visit prints as a revision.
      const revision = await tx.visitReopening.count({ where: { visitId } });

      return {
        workshopName: workshop.name,
        branchName: branch?.name ?? "",
        number: visit.number,
        revision,
        closedAt: bill.visit.closedAt!,
        closedByName: bill.visit.closedByName,
        plate: visit.car.plate,
        province: visit.car.province,
        cooperativeName: visit.car.cooperative.name,
        mileageKm: visit.mileageKm,
        chargedName: visit.chargedName,
        items: bill.items,
        owedSatang: bill.owedSatang,
        cooperativeSatang: bill.cooperativeSatang,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export type RepairBill = NonNullable<Awaited<ReturnType<typeof repairBill>>>;
