import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { AppointmentGone, appointmentOfCar, arriveWithVisit } from "@/lib/appointments";
import { isUniqueViolation } from "@/lib/db-errors";
import { MileageMissingReason } from "@/lib/generated/prisma/enums";
import { can } from "@/lib/permissions";
import { forWorkshop } from "@/lib/tenant";
import { allocateVisitNumber } from "@/lib/visit-number";

/**
 * Opening a Visit at the counter (issue 14; CONTEXT.md: Visit, Contract
 * Holder).
 *
 * Reads go through the person's own client (lib/access.ts). Three things
 * deliberately use the Workshop-wide client, forWorkshop(), and each says so
 * where it does:
 *
 * - a car's Visits at EVERY Branch (its last mileage, whether it is already
 *   in another Branch, its last few Visits), because a car can come to any
 *   Branch and its history shows them all;
 * - the write that opens the Visit, because it takes the next Visit number
 *   from the Workshop row, which nobody writes through their own client, and
 *   the number and the Visit must be one transaction to stay gap-free.
 *
 * Mistakes a person can make at the form come back as an error KEY from
 * messages (errors.*).
 */

export type VisitError =
  | "required"
  | "notFound"
  | "branchRequired"
  | "branchClosed"
  | "mileageRequired"
  | "invalidMileage"
  | "mileageBelowLast"
  | "symptomRequired"
  | "symptomTooLong"
  | "chargedNameRequired"
  | "nameTooLong"
  | "alreadyOpen"
  | "appointmentGone";

export type OpenVisitResult =
  | { ok: true; id: string; number: number }
  | { ok: false; error: VisitError; lastMileageKm?: number };

/** Who is opening the Visit: their client's Actor, plus who they are. */
export type Opener = Actor & { staffId: string; name: string };

export const MILEAGE_REASONS = Object.values(MileageMissingReason);
const MAX_MILEAGE = 9_999_999;
const MAX_SYMPTOM = 500;
const MAX_NAME = 80;
/** How many past Visits the counter shows beside the form. */
export const RECENT_VISITS = 5;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: VisitError, lastMileageKm?: number) =>
  ({ ok: false, error, ...(lastMileageKm == null ? {} : { lastMileageKm }) }) as const;

/** "612,480" / "612 480" → 612480; null if it is not a whole number of km. */
export function parseMileage(input: string): number | null {
  const digits = input.replace(/[\s,._]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const km = Number(digits);
  return km <= MAX_MILEAGE ? km : null;
}

// ------------------------------------------------------ across Branches

/**
 * A car's Visits at every Branch: the open one if any, the last few, and its
 * last recorded mileage. Workshop-wide on purpose (see the top of this
 * file); it returns no prices and no people.
 */
export async function visitsOfCar(workshopId: string, carId: string) {
  const db = forWorkshop(workshopId);
  const recent = await db.visit.findMany({
    where: { carId },
    orderBy: { openedAt: "desc" },
    take: RECENT_VISITS,
    select: {
      id: true,
      number: true,
      openedAt: true,
      closedAt: true,
      mileageKm: true,
      symptom: true,
      branch: { select: { name: true } },
    },
  });
  const lastReading = await db.visit.findFirst({
    where: { carId, mileageKm: { not: null } },
    orderBy: { openedAt: "desc" },
    select: { mileageKm: true },
  });
  return {
    open: recent.find((visit) => visit.closedAt == null) ?? null,
    recent,
    lastMileageKm: lastReading?.mileageKm ?? null,
  };
}

/**
 * Which of these cars are in a workshop now, and where: Workshop-wide on
 * purpose, so the counter of one Branch knows a car is at another.
 */
export async function openVisitsOfCars(workshopId: string, carIds: string[]) {
  type Open = { id: string; number: number; branchId: string; branchName: string };
  if (carIds.length === 0) return new Map<string, Open>();
  const open = await forWorkshop(workshopId).visit.findMany({
    where: { carId: { in: carIds }, closedAt: null },
    select: { id: true, carId: true, number: true, branchId: true, branch: { select: { name: true } } },
  });
  return new Map<string, Open>(
    open.map((visit) => [
      visit.carId,
      { id: visit.id, number: visit.number, branchId: visit.branchId, branchName: visit.branch.name },
    ]),
  );
}

// ----------------------------------------------------------------- open

export type OpenVisitInput = {
  carId: string;
  /** A Manager names the Branch; anyone else opens it at their own. */
  branchId?: string;
  /** As typed. Ignored when a missing-mileage reason is given. */
  mileage?: string;
  missingReason?: string;
  symptom: string;
  broughtBy?: string;
  /**
   * Omitted: charge the car's recorded Contract Holder. A name: charge this
   * person instead, which raises a Contract Mismatch unless it IS the
   * recorded Contract Holder's name.
   */
  chargedName?: string;
  /** The Clerk has seen that the mileage is below the last one and keeps it. */
  confirmLowMileage?: boolean;
  /**
   * The car's Appointment, when the Clerk does its planned work on this
   * Visit (issue 29): it has arrived, and its work goes on the Visit.
   */
  appointmentId?: string;
};

/**
 * Open a Visit for a car that has arrived. Mileage is required unless the
 * Clerk says why it could not be read; a mileage below the car's last one
 * asks the Clerk to check, and goes through once they confirm. The Visit
 * charges the car's Contract Holder, or the name the Clerk corrects it to: a
 * correction changes only this Visit and is flagged to the office as a
 * Contract Mismatch; the car's Contract Holder stays as it is.
 */
export async function openVisit(opener: Opener, input: OpenVisitInput): Promise<OpenVisitResult> {
  if (!can(opener.role, "visit.open")) {
    throw new AccessError(`a ${opener.role} cannot open a Visit`);
  }
  const db = forStaff(opener);

  // The Branch: the Clerk's own, whatever the form says; a Manager's choice.
  const branchId = opener.branchId ?? input.branchId ?? "";
  if (!branchId) return fail("branchRequired");
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { active: true } });
  if (!branch) return fail("notFound");
  if (!branch.active) return fail("branchClosed");

  const symptom = squash(input.symptom ?? "");
  if (!symptom) return fail("symptomRequired");
  if (symptom.length > MAX_SYMPTOM) return fail("symptomTooLong");
  const broughtByName = squash(input.broughtBy ?? "") || null;
  if (broughtByName && broughtByName.length > MAX_NAME) return fail("nameTooLong");

  let mileageKm: number | null = null;
  let mileageMissingReason: MileageMissingReason | null = null;
  if (input.missingReason) {
    if (!(MILEAGE_REASONS as string[]).includes(input.missingReason)) return fail("mileageRequired");
    mileageMissingReason = input.missingReason as MileageMissingReason;
  } else {
    if (!input.mileage?.trim()) return fail("mileageRequired");
    mileageKm = parseMileage(input.mileage);
    if (mileageKm == null) return fail("invalidMileage");
  }

  const car = await db.car.findUnique({ where: { id: input.carId }, select: { id: true } });
  if (!car) return fail("notFound");
  const holder = await db.contractPeriod.findFirst({
    where: { carId: car.id, endsOn: null },
    select: { driver: { select: { id: true, name: true } } },
  });

  // Who this Visit charges.
  let charged: { driverId: string | null; name: string };
  const typed = input.chargedName == null ? null : squash(input.chargedName);
  if (typed == null) {
    if (!holder) return fail("chargedNameRequired");
    charged = { driverId: holder.driver.id, name: holder.driver.name };
  } else {
    if (!typed) return fail("chargedNameRequired");
    if (typed.length > MAX_NAME) return fail("nameTooLong");
    charged =
      holder && typed === holder.driver.name
        ? { driverId: holder.driver.id, name: holder.driver.name }
        : { driverId: null, name: typed };
  }
  const mismatch = charged.driverId == null;

  // The Appointment, read through the Clerk's own client: theirs to see,
  // for this car, and at the Branch the Visit opens at.
  if (input.appointmentId) {
    const appointment = await appointmentOfCar(db, car.id, branchId);
    if (appointment?.id !== input.appointmentId) return fail("appointmentGone");
  }

  const history = await visitsOfCar(opener.workshopId, car.id);
  if (history.open) return fail("alreadyOpen");
  if (
    mileageKm != null &&
    history.lastMileageKm != null &&
    mileageKm < history.lastMileageKm &&
    !input.confirmLowMileage
  ) {
    return fail("mileageBelowLast", history.lastMileageKm);
  }

  // Workshop-wide on purpose: the Visit number lives on the Workshop row
  // (see the top of this file). Everything written here was checked above
  // through the person's own client, and the Branch is theirs.
  try {
    return await forWorkshop(opener.workshopId).$transaction(async (tx) => {
      const number = await allocateVisitNumber(tx, opener.workshopId);
      const visit = await tx.visit.create({
        data: {
          workshopId: opener.workshopId,
          branchId,
          carId: car.id,
          number,
          openedByStaffId: opener.staffId,
          openedByName: opener.name,
          mileageKm,
          mileageMissingReason,
          symptom,
          broughtByName,
          chargedDriverId: charged.driverId,
          chargedName: charged.name,
        },
        select: { id: true, number: true },
      });
      if (mismatch) {
        await tx.contractMismatch.create({
          data: {
            workshopId: opener.workshopId,
            branchId,
            visitId: visit.id,
            carId: car.id,
            recordedDriverId: holder?.driver.id ?? null,
            recordedName: holder?.driver.name ?? null,
            chargedName: charged.name,
          },
        });
      }
      if (input.appointmentId) {
        await arriveWithVisit(tx, opener, input.appointmentId, { id: visit.id, carId: car.id, branchId });
      }
      return { ok: true as const, id: visit.id, number: visit.number };
    });
  } catch (error) {
    // Its Appointment arrived with another Visit, or was cancelled, meanwhile.
    if (error instanceof AppointmentGone) return fail("appointmentGone");
    // Someone opened a Visit for this car a moment ago.
    if (isUniqueViolation(error)) return fail("alreadyOpen");
    throw error;
  }
}

// ----------------------------------------------------------------- lists

/**
 * The open Visits this person may see: the cars now in their Branch (a
 * Manager: in every Branch), oldest first.
 */
export async function listOpenVisits(db: StaffDb) {
  const visits = await db.visit.findMany({
    where: { closedAt: null },
    orderBy: { openedAt: "asc" },
    select: {
      id: true,
      number: true,
      branchId: true,
      openedAt: true,
      symptom: true,
      chargedName: true,
      car: { select: { plate: true, brand: true, cooperative: { select: { name: true } } } },
    },
  });
  // Branch names are read directly: a Branch-scoped table cannot be reached
  // through a relation by anyone but a Manager (lib/access.ts).
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const names = new Map(branches.map((branch) => [branch.id, branch.name]));
  return visits.map((visit) => ({ ...visit, branchName: names.get(visit.branchId) ?? "" }));
}

/** One Visit as its page shows it, if this person may see it; or null. */
export async function getVisit(db: StaffDb, visitId: string) {
  const visit = await db.visit.findUnique({
    where: { id: visitId },
    select: {
      id: true,
      number: true,
      branchId: true,
      openedAt: true,
      openedByName: true,
      closedAt: true,
      noRepairReason: true,
      mileageKm: true,
      mileageMissingReason: true,
      symptom: true,
      broughtByName: true,
      chargedDriverId: true,
      chargedName: true,
      car: { select: { id: true, plate: true, province: true, brand: true, model: true, fuel: true, cooperative: { select: { name: true } } } },
    },
  });
  if (!visit) return null;
  // Read directly, as in listOpenVisits().
  const branch = await db.branch.findUnique({ where: { id: visit.branchId }, select: { name: true } });
  return { ...visit, branchName: branch?.name ?? "" };
}
