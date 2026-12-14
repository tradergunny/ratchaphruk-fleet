import { AccessError, forStaff, hiddenFor, stripHidden, type Actor } from "@/lib/access";
import { getCar } from "@/lib/cars";
import { visitBills } from "@/lib/closing";
import { can } from "@/lib/permissions";
import { forWorkshop } from "@/lib/tenant";

/**
 * The car's page (issue 25; CONTEXT.md: Contract Holder, Visit, Branch): one
 * history for the car, whoever holds it now and wherever it was repaired.
 *
 * - The car and its Cooperative, and its last mileage, for everyone who may
 *   open the page. Its Contract Holder since when and its regular Drivers
 *   only for the counter, who may read the people behind a car
 *   (lib/access.ts).
 * - Every Visit, newest first: its Branch, its work, the parts signed for
 *   under each piece of work. For the counter, also the name it charged:
 *   that name was copied when the Visit opened, so a Visit keeps the
 *   Contract Holder of its day after the car changes hands.
 * - Prices only for a role that sees prices.
 * - Photos of the Visits in the person's own Branch, or every Branch for a
 *   Manager: the same Visits they can open.
 */
export async function carHistory(actor: Actor, carId: string) {
  if (!can(actor.role, "car.history")) throw new AccessError(`a ${actor.role} cannot open a car's history`);
  const db = forStaff(actor);

  const car = await db.car.findUnique({
    where: { id: carId },
    select: {
      id: true,
      plate: true,
      province: true,
      brand: true,
      model: true,
      fuel: true,
      portfolio: true,
      rentalStatus: true,
      listReadOn: true,
      cooperative: { select: { name: true } },
    },
  });
  if (!car) return null;
  const people = can(actor.role, "counter.view") ? await getCar(db, carId) : null;
  const everyVisit = await everyBranchVisits(actor, carId, people != null);
  const lastMileageKm = everyVisit.find((visit) => visit.mileageKm != null)?.mileageKm ?? null;
  // Photos (issue 26) through the person's own client: only their Branch's
  // Visits, so a photo is never shown to someone who could not open it.
  const reach = everyVisit.filter((visit) => visit.inReach).map((visit) => visit.id);
  const photos = reach.length
    ? await db.visitPhoto.findMany({
        where: { visitId: { in: reach } },
        orderBy: { createdAt: "asc" },
        select: { id: true, visitId: true, width: true, height: true },
      })
    : [];
  const visits = everyVisit.map((visit) => ({
    ...visit,
    photos: photos.filter((photo) => photo.visitId === visit.id),
  }));

  return {
    car,
    contract: people?.contract ?? null,
    regularDrivers: people?.regularDrivers ?? null,
    /** Whose LINE is linked to the car now (issue 28), for the counter. */
    lineLinked: people?.lineLinked ?? [],
    lastMileageKm,
    visits,
  };
}

export type CarHistory = NonNullable<Awaited<ReturnType<typeof carHistory>>>;
export type HistoryVisit = CarHistory["visits"][number];

/**
 * The car's Visits at EVERY Branch, with their bills. This is the one read
 * that crosses the Branch rule on purpose, with the Workshop-wide client: a
 * car can come to any Branch, and its history shows them all (CONTEXT.md:
 * Branch, ruled 2026-11-20; ADR-002). It returns no secrets, and no price to
 * a role that does not see prices: the same fields forStaff() would hide are
 * removed here before anything leaves.
 *
 * Whether the person may open a Visit's own page is still decided there; this
 * only says which Visits are in their Branch.
 */
async function everyBranchVisits(actor: Actor, carId: string, seesPeople: boolean) {
  const db = forWorkshop(actor.workshopId);
  const visits = await db.visit.findMany({
    where: { carId },
    orderBy: { openedAt: "desc" },
    select: {
      id: true,
      number: true,
      branchId: true,
      openedAt: true,
      closedAt: true,
      mileageKm: true,
      mileageMissingReason: true,
      symptom: true,
      chargedName: true,
      noRepairReason: true,
      branch: { select: { name: true } },
    },
  });
  const bills = await visitBills(db, visits.map((visit) => visit.id));
  // For the status of the Visit still open (lib/car-status.ts): how many of
  // its Parts Requisitions the parts room has not handed over. A count only.
  const openIds = visits.filter((visit) => visit.closedAt == null).map((visit) => visit.id);
  const partsWaiting = openIds.length
    ? await db.partsRequisition.count({ where: { visitId: { in: openIds }, status: "WAITING" } })
    : 0;

  const history = visits.map(({ branch, chargedName, ...visit }) => {
    const bill = bills.get(visit.id);
    return {
      ...visit,
      /** The name this Visit charged, for the counter only, as on the Visit's page. */
      chargedName: seesPeople ? chargedName : null,
      branchName: branch.name,
      /** In this person's reach: their own Branch, or every Branch for a Manager. */
      inReach: actor.branchId == null || actor.branchId === visit.branchId,
      /** A car has at most one open Visit, so the count is that Visit's. */
      partsWaiting: visit.closedAt == null ? partsWaiting : 0,
      work: (bill?.items ?? []).map((item) => ({
        id: item.id,
        title: item.title,
        payer: item.payer,
        priceSatang: item.priceSatang,
        parts: item.parts.map((part) => ({
          lineId: part.lineId,
          name: part.name,
          quantity: part.quantity,
          payer: part.payer,
          totalSatang: part.totalSatang,
        })),
      })),
      /** What the Contract Holder owed, once closed with a bill. */
      owedSatang: visit.closedAt != null && visit.noRepairReason == null ? (bill?.owedSatang ?? null) : null,
    };
  });
  return stripHidden(history, hiddenFor(actor.role));
}
