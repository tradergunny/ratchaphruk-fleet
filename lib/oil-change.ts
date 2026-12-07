import { AccessError, type Actor, type StaffDb } from "@/lib/access";
import { appointmentsOfCars } from "@/lib/appointments";
import { addDaysInput, parseDateInput, todayInput } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { forWorkshop } from "@/lib/tenant";

/**
 * Oil change due by mileage (issue 31; CONTEXT.md: Appointment).
 *
 * A car's next oil change is due on an ESTIMATED date, worked out from the
 * Workshop's change interval in km and how far that car travels per day
 * between its recorded mileage readings. Today's mileage is never assumed:
 * the date is projected from readings we have, never counted down from one
 * we do not.
 *
 * - A mileage reading is a Visit's mileage, at any Branch, with the time the
 *   Visit opened.
 * - A past oil change is a piece of work whose Repair Type counts as an oil
 *   change (a setting of each Repair Type). Freely typed work never counts:
 *   it is not matched by its words.
 * - km per day comes from the car's first and latest readings. Readings less
 *   than a day apart, or fewer than two, are not enough.
 * - The next one is due when the car reaches the last oil change's mileage
 *   plus the interval, projected from the latest reading. When the Visit of
 *   that oil change has no reading, it is the interval's worth of days after
 *   that Visit.
 *
 * The interval starts unset, because the workshop's own is not known yet
 * (issue 31, ruled 2026-12-08): nothing is due until a Manager sets it.
 */

const DAY = 24 * 60 * 60 * 1000;

/** A car is listed as due when its estimated date is no later than this many days ahead. */
export const DUE_WITHIN_DAYS = 14;
/** What a Manager may set, to catch a slip of the keyboard; not the workshop's own value. */
export const INTERVAL_MIN_KM = 500;
export const INTERVAL_MAX_KM = 100_000;

export type Reading = { at: Date; km: number };
export type OilChange = { at: Date; km: number | null };

export type OilEstimate =
  /** Fewer than two readings, or all of them within a day. */
  | { kind: "notEnoughReadings" }
  /** The readings do not go up, so they give no distance per day. */
  | { kind: "readingsUnclear" }
  /** No piece of work of an oil-change Repair Type on record. */
  | { kind: "noOilChange" }
  | {
      kind: "estimated";
      /** The Bangkok calendar day it is due, as midnight UTC (like a Postgres DATE). */
      dueOn: Date;
      kmPerDay: number;
      lastOilChange: OilChange;
    };

/**
 * The estimate for one car. Pure: `readings` in any order, `lastOilChange`
 * the latest one on record or null, `intervalKm` the Workshop's setting.
 */
export function estimateOilChange(readings: Reading[], lastOilChange: OilChange | null, intervalKm: number): OilEstimate {
  if (readings.length < 2) return { kind: "notEnoughReadings" };
  const sorted = [...readings].sort((x, y) => x.at.getTime() - y.at.getTime());
  const first = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;
  const days = (latest.at.getTime() - first.at.getTime()) / DAY;
  if (days < 1) return { kind: "notEnoughReadings" };
  const kmPerDay = (latest.km - first.km) / days;
  if (!(kmPerDay > 0)) return { kind: "readingsUnclear" };
  if (!lastOilChange) return { kind: "noOilChange" };

  const dueAt =
    lastOilChange.km == null
      ? lastOilChange.at.getTime() + (intervalKm / kmPerDay) * DAY
      : latest.at.getTime() + ((lastOilChange.km + intervalKm - latest.km) / kmPerDay) * DAY;
  return { kind: "estimated", dueOn: calendarDay(dueAt), kmPerDay, lastOilChange };
}

/**
 * The Bangkok calendar day of a moment, kept within years 1000–9999: a car
 * that barely moves can project centuries ahead, and a date input holds four
 * digits. Such a date is simply far from due.
 */
function calendarDay(at: number): Date {
  const clamped = Math.min(Math.max(at, Date.UTC(1000, 0, 1)), Date.UTC(9999, 11, 30));
  return parseDateInput(todayInput(new Date(clamped)))!;
}

/** Whether an estimated date is due: on or before `DUE_WITHIN_DAYS` days from today. */
export function isDue(dueOn: Date, now = new Date()): boolean {
  return dueOn <= parseDateInput(addDaysInput(todayInput(now), DUE_WITHIN_DAYS))!;
}

/**
 * The mileage readings and the last oil change of these cars, from Visits at
 * every Branch. Workshop-wide on purpose: a car can come to any Branch, and
 * Sales, who books it in, reads no Visit at all (lib/access.ts). It returns
 * only km, times and which Repair Type: no prices, no people, no work text.
 */
async function oilChangeFacts(workshopId: string, carIds: string[]) {
  const facts = new Map<string, { readings: Reading[]; lastOilChange: OilChange | null }>();
  for (const carId of carIds) facts.set(carId, { readings: [], lastOilChange: null });
  if (carIds.length === 0) return facts;
  const db = forWorkshop(workshopId);
  const visits = await db.visit.findMany({
    where: { carId: { in: carIds }, mileageKm: { not: null } },
    select: { carId: true, openedAt: true, mileageKm: true },
  });
  for (const visit of visits) facts.get(visit.carId)!.readings.push({ at: visit.openedAt, km: visit.mileageKm! });
  const changes = await db.workItem.findMany({
    where: { repairType: { countsAsOilChange: true }, visit: { carId: { in: carIds } } },
    select: { visit: { select: { carId: true, openedAt: true, mileageKm: true } } },
  });
  for (const { visit } of changes) {
    const fact = facts.get(visit.carId)!;
    if (!fact.lastOilChange || fact.lastOilChange.at < visit.openedAt) {
      fact.lastOilChange = { at: visit.openedAt, km: visit.mileageKm };
    }
  }
  return facts;
}

/**
 * The due list for Sales, the Clerk and the Manager: the cars whose oil
 * change is due, earliest first, with any Appointment they already have; and
 * the cars it cannot be estimated for, with why. `intervalKm` is null, and
 * both lists empty, while the interval is unset.
 */
export async function oilChangeList(db: StaffDb, actor: Actor, now = new Date()) {
  if (!can(actor.role, "oilchange.view")) throw new AccessError(`a ${actor.role} cannot see the oil-change list`);
  const intervalKm = await oilChangeInterval(db);
  if (intervalKm == null) return { intervalKm, due: [], unknown: [] };

  const cars = await db.car.findMany({ select: { id: true, plate: true }, orderBy: { plate: "asc" } });
  const facts = await oilChangeFacts(
    actor.workshopId,
    cars.map((car) => car.id),
  );
  const due: { carId: string; plate: string; dueOn: Date; lastOilChange: OilChange; kmPerDay: number }[] = [];
  const unknown: { carId: string; plate: string; reason: Exclude<OilEstimate["kind"], "estimated"> }[] = [];
  for (const car of cars) {
    const fact = facts.get(car.id)!;
    const estimate = estimateOilChange(fact.readings, fact.lastOilChange, intervalKm);
    if (estimate.kind !== "estimated") unknown.push({ carId: car.id, plate: car.plate, reason: estimate.kind });
    else if (isDue(estimate.dueOn, now)) due.push({ carId: car.id, plate: car.plate, ...estimate });
  }
  due.sort((x, y) => x.dueOn.getTime() - y.dueOn.getTime());
  const booked = await appointmentsOfCars(
    db,
    due.map((car) => car.carId),
  );
  return {
    intervalKm,
    due: due.map((car) => ({ ...car, appointment: booked.get(car.carId) ?? null })),
    unknown,
  };
}

/** The Workshop's interval in km, or null while it is unset. */
export async function oilChangeInterval(db: StaffDb) {
  const workshop = await db.workshop.findFirst({ select: { oilChangeIntervalKm: true } });
  return workshop?.oilChangeIntervalKm ?? null;
}

/** The first Repair Type that counts as an oil change and is still offered, to name the work of an Appointment. */
export async function oilChangeRepairType(db: StaffDb) {
  return db.repairType.findFirst({
    where: { countsAsOilChange: true, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

// --------------------------------------------------------------- settings

export type IntervalResult = { ok: true } | { ok: false; error: "invalidInterval" };

/**
 * A Manager sets the interval, or clears it with an empty value. Nobody
 * writes the Workshop row through forStaff() (lib/access.ts), so this one
 * write uses forWorkshop(), after checking the permission, and touches only
 * this column.
 */
export async function setOilChangeInterval(actor: Actor, input: string): Promise<IntervalResult> {
  if (!can(actor.role, "workshop.settings")) throw new AccessError(`a ${actor.role} cannot change the Workshop's settings`);
  const typed = input.replace(/[\s,]/g, "");
  let km: number | null = null;
  if (typed) {
    if (!/^\d+$/.test(typed)) return { ok: false, error: "invalidInterval" };
    km = Number(typed);
    if (km < INTERVAL_MIN_KM || km > INTERVAL_MAX_KM) return { ok: false, error: "invalidInterval" };
  }
  await forWorkshop(actor.workshopId).workshop.update({
    where: { id: actor.workshopId },
    data: { oilChangeIntervalKm: km },
  });
  return { ok: true };
}

/** A Manager chooses which Repair Types count as an oil change; the rest do not. */
export async function setOilChangeTypes(db: StaffDb, repairTypeIds: string[]) {
  await db.repairType.updateMany({
    where: { countsAsOilChange: true, id: { notIn: repairTypeIds } },
    data: { countsAsOilChange: false },
  });
  if (repairTypeIds.length > 0) {
    await db.repairType.updateMany({
      where: { id: { in: repairTypeIds } },
      data: { countsAsOilChange: true },
    });
  }
}
