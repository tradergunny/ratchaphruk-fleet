import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { isCheckViolation, isUniqueViolation } from "@/lib/db-errors";
import { addDaysInput, parseDateInput, todayInput, toDateInput } from "@/lib/dates";
import type { HalfDay, Payer } from "@/lib/generated/prisma/enums";
import { carsForLineUser, lineUserFor } from "@/lib/line-link";
import {
  invitation,
  lineWords,
  pickDay,
  text,
  ticket,
  whenText,
  type CardAppointment,
  type LineMessage,
  type LinePush,
  type Slot,
} from "@/lib/line-messages";
import { can } from "@/lib/permissions";
import { forWorkshop, type TenantDb } from "@/lib/tenant";

/**
 * Appointments (issue 29, decision 33; CONTEXT.md: Appointment).
 *
 * Sales or the Clerk makes one for a car: a day, the morning or the
 * afternoon, the work expected, and the problem the driver reports. No hour,
 * and no limit per half-day. The invitation goes to the car's Contract
 * Holder at that time: on LINE when they are linked to the car and LINE took
 * the message, otherwise the Clerk phones and records the answer. The driver
 * accepts, or asks for another day, which moves it there.
 *
 * An Appointment is waiting for an answer, confirmed, arrived or missed. It
 * has arrived once a Visit is opened for it (lib/visits.ts), and is missed
 * when its half-day passes without the car. A waiting or missed one stays in
 * front of staff to phone or rebook; nothing chases the driver: a message
 * goes to LINE only when staff make or rebook one, and as a reply.
 *
 * Staff work through their own client (lib/access.ts), which keeps Sales
 * and the Clerk to their Branch and Sales away from prices. Three things use
 * the Workshop-wide client and say so where they do: sending the invitation
 * (it needs the LINE user, a secret forStaff() removes), the driver's answer
 * from LINE (nobody is signed in), and the planned work written when a Visit
 * opens (inside the Visit's own transaction).
 *
 * The database holds what overlapping requests could break: one Appointment
 * still to come per car, one Visit per Appointment and of the same car, and
 * nothing changes once arrived or cancelled (prisma/migrations/*_appointments).
 * The answer to a LINE button is one conditional write on the revision the
 * button was for, so a second tap, a retried webhook or a button from before
 * a rebooking changes nothing.
 */

export type AppointmentError =
  | "notFound"
  | "required"
  | "branchRequired"
  | "branchClosed"
  | "invalidDay"
  | "dayPast"
  | "workTooLong"
  | "problemTooLong"
  | "alreadyBooked"
  | "settled"
  | "requestAnswered"
  | "sameDay";

export type AppointmentResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: AppointmentError };

/** Who is making or changing it: their client's Actor, plus who they are. */
export type Booker = Actor & { staffId: string; name: string };

/** Where an Appointment stands. Arrived and missed are read, never stored. */
export type AppointmentState = "waiting" | "confirmed" | "arrived" | "missed" | "cancelled";

export const HALVES = ["MORNING", "AFTERNOON"] as const satisfies readonly HalfDay[];

const MAX_WORK = 120;
const MAX_PROBLEM = 500;
/** How far ahead a driver may ask for another day in LINE. */
export const PICK_DAYS = 6;
const MAX_MOVE_DAYS = 14;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: AppointmentError) => ({ ok: false, error }) as const;
const HOUR = 60 * 60 * 1000;

/**
 * When a half-day is over, in Bangkok time: the morning at noon, the
 * afternoon at midnight. `day` is a Postgres DATE, midnight UTC, which is
 * 07:00 in Bangkok.
 */
export function halfDayEnds(day: Date, half: HalfDay): Date {
  return new Date(day.getTime() + (half === "MORNING" ? 5 : 17) * HOUR);
}

/** Where one Appointment stands at `now`. */
export function appointmentState(
  a: { status: "WAITING" | "CONFIRMED"; day: Date; half: HalfDay; visitId: string | null; cancelledAt: Date | null },
  now = new Date(),
): AppointmentState {
  if (a.cancelledAt) return "cancelled";
  if (a.visitId) return "arrived";
  if (halfDayEnds(a.day, a.half) <= now) return "missed";
  return a.status === "CONFIRMED" ? "confirmed" : "waiting";
}

export function clientFor(booker: Booker) {
  if (!can(booker.role, "appointment.make")) {
    throw new AccessError(`a ${booker.role} cannot make an Appointment`);
  }
  return forStaff(booker);
}

/** A day and half from a form, or why not. The half-day must not be over. */
export function parseSlot(dayInput: string, halfInput: string, now: Date) {
  const day = parseDateInput(dayInput ?? "");
  if (!day || !(HALVES as readonly string[]).includes(halfInput)) return fail("invalidDay");
  const half = halfInput as HalfDay;
  if (halfDayEnds(day, half) <= now) return fail("dayPast");
  return { ok: true as const, day, half };
}

/**
 * The work expected, from a form: a Repair Type from the list, which wins,
 * or the work typed.
 */
export async function parseWork(db: StaffDb, input: { repairTypeId?: string; work?: string }) {
  if (input.repairTypeId) {
    const type = await db.repairType.findUnique({
      where: { id: input.repairTypeId },
      select: { id: true, name: true, active: true },
    });
    if (!type || !type.active) return fail("notFound");
    return { ok: true as const, work: type.name, repairTypeId: type.id as string | null };
  }
  const work = squash(input.work ?? "");
  if (!work) return fail("required");
  if (work.length > MAX_WORK) return fail("workTooLong");
  return { ok: true as const, work, repairTypeId: null as string | null };
}

/** The car's Contract Holder now, or null. */
async function holderOf(db: StaffDb | TenantDb, carId: string) {
  const period = await db.contractPeriod.findFirst({
    where: { carId, endsOn: null },
    select: { driver: { select: { id: true, name: true } } },
  });
  return period?.driver ?? null;
}

// ------------------------------------------------------------------ make

export type MakeInput = {
  carId: string;
  /** A Manager names the Branch; anyone else books at their own. */
  branchId?: string;
  /** "YYYY-MM-DD", Bangkok. */
  day: string;
  half: string;
  /** A Repair Type from the list; wins over `work` when both are given. */
  repairTypeId?: string;
  work?: string;
  problem?: string;
};

/**
 * Sales or the Clerk makes an Appointment, and the invitation goes out: on
 * LINE when the Contract Holder is linked and LINE takes it, otherwise it
 * waits for the Clerk's phone call.
 */
export async function makeAppointment(
  booker: Booker,
  input: MakeInput,
  push: LinePush,
  now = new Date(),
): Promise<AppointmentResult<{ id: string; invitedVia: "LINE" | "PHONE" }>> {
  const db = clientFor(booker);

  const branchId = booker.branchId ?? input.branchId ?? "";
  if (!branchId) return fail("branchRequired");
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { active: true } });
  if (!branch) return fail("notFound");
  if (!branch.active) return fail("branchClosed");

  const slot = parseSlot(input.day, input.half, now);
  if (!slot.ok) return slot;

  const planned = await parseWork(db, input);
  if (!planned.ok) return planned;
  const { work, repairTypeId } = planned;
  const problem = squash(input.problem ?? "") || null;
  if (problem && problem.length > MAX_PROBLEM) return fail("problemTooLong");

  const car = await db.car.findUnique({ where: { id: input.carId }, select: { id: true } });
  if (!car) return fail("notFound");
  const holder = await holderOf(db, car.id);

  let id: string;
  try {
    const row = await db.appointment.create({
      data: {
        workshopId: booker.workshopId,
        branchId,
        carId: car.id,
        day: slot.day,
        half: slot.half,
        work,
        repairTypeId,
        problem,
        inviteeDriverId: holder?.id ?? null,
        inviteeName: holder?.name ?? null,
        // Until LINE has taken the invitation, it is the Clerk's to phone.
        invitedVia: "PHONE",
        invitedAt: now,
        createdByStaffId: booker.staffId,
        createdByName: booker.name,
      },
      select: { id: true },
    });
    id = row.id;
  } catch (error) {
    // The car already has an Appointment to come, maybe made a moment ago
    // by someone else: rebook that one instead.
    if (isUniqueViolation(error)) return fail("alreadyBooked");
    throw error;
  }
  const invitedVia = await sendInvitation(booker.workshopId, id, push);
  return { ok: true, id, invitedVia };
}

/**
 * Send the invitation of one Appointment to its invitee on LINE (the
 * Contract Holder, or the driver whose request it answers), if they are
 * linked to the car now, and record that it went. `lead` goes before it. Workshop-wide on
 * purpose: the LINE user is a secret no staff client returns. It writes only
 * `invitedVia` of this Appointment, and only while it is still the same
 * booking.
 */
export async function sendInvitation(
  workshopId: string,
  appointmentId: string,
  push: LinePush,
  lead: LineMessage[] = [],
): Promise<"LINE" | "PHONE"> {
  const db = forWorkshop(workshopId);
  const a = await db.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true,
      revision: true,
      carId: true,
      day: true,
      half: true,
      work: true,
      inviteeDriverId: true,
      inviteeName: true,
      car: { select: { plate: true } },
    },
  });
  if (!a?.inviteeDriverId) return "PHONE";
  const lineUserId = await lineUserFor(workshopId, a.carId, a.inviteeDriverId);
  if (!lineUserId) return "PHONE";
  const sent = await push(lineUserId, [...lead, invitation({ ...a, plate: a.car.plate })]);
  if (!sent) return "PHONE";
  const { count } = await db.appointment.updateMany({
    where: { id: a.id, revision: a.revision, visitId: null, cancelledAt: null },
    data: { invitedVia: "LINE" },
  });
  return count === 1 ? "LINE" : "PHONE";
}

/** An Appointment this person may change: in reach, not arrived, not cancelled. */
async function changeable(db: StaffDb, id: string) {
  const a = await db.appointment.findUnique({
    where: { id },
    select: { id: true, revision: true, visitId: true, cancelledAt: true },
  });
  if (!a) return fail("notFound");
  if (a.visitId || a.cancelledAt) return fail("settled");
  return { ok: true as const, a };
}

/** A refused write from the database's own rules: it arrived or was changed meanwhile. */
export const settledMeanwhile = (error: unknown) => isCheckViolation(error) || isUniqueViolation(error);

/**
 * Staff rebook it on another day: a new invitation goes to whoever is the
 * Contract Holder now, and it waits for their answer again.
 */
export async function rebookAppointment(
  booker: Booker,
  id: string,
  input: { day: string; half: string },
  push: LinePush,
  now = new Date(),
): Promise<AppointmentResult> {
  const db = clientFor(booker);
  const found = await changeable(db, id);
  if (!found.ok) return found;
  const slot = parseSlot(input.day, input.half, now);
  if (!slot.ok) return slot;
  const car = await db.appointment.findUniqueOrThrow({ where: { id }, select: { carId: true } });
  const holder = await holderOf(db, car.carId);
  try {
    const { count } = await db.appointment.updateMany({
      where: { id, revision: found.a.revision, visitId: null, cancelledAt: null },
      data: {
        day: slot.day,
        half: slot.half,
        status: "WAITING",
        revision: found.a.revision + 1,
        inviteeDriverId: holder?.id ?? null,
        inviteeName: holder?.name ?? null,
        invitedVia: "PHONE",
        invitedAt: now,
        answeredAt: null,
        answeredVia: null,
        answerRecordedByName: null,
      },
    });
    if (count !== 1) return fail("settled");
  } catch (error) {
    if (settledMeanwhile(error)) return fail("settled");
    throw error;
  }
  await sendInvitation(booker.workshopId, id, push);
  return { ok: true };
}

/**
 * The Clerk phoned and writes down the answer: the driver accepts, or asks
 * for another day, which is then confirmed for that day.
 */
export async function recordPhoneAnswer(
  booker: Booker,
  id: string,
  input: { answer: "accept" | "otherDay"; day?: string; half?: string },
  now = new Date(),
): Promise<AppointmentResult> {
  const db = clientFor(booker);
  const found = await changeable(db, id);
  if (!found.ok) return found;
  const answered = {
    status: "CONFIRMED" as const,
    answeredAt: now,
    answeredVia: "PHONE" as const,
    answerRecordedByName: booker.name,
  };
  let data: Record<string, unknown> = answered;
  if (input.answer === "otherDay") {
    const slot = parseSlot(input.day ?? "", input.half ?? "", now);
    if (!slot.ok) return slot;
    data = { ...answered, day: slot.day, half: slot.half, revision: found.a.revision + 1 };
  } else if (input.answer !== "accept") {
    return fail("required");
  }
  try {
    const { count } = await db.appointment.updateMany({
      where: { id, revision: found.a.revision, visitId: null, cancelledAt: null },
      data,
    });
    return count === 1 ? { ok: true } : fail("settled");
  } catch (error) {
    if (settledMeanwhile(error)) return fail("settled");
    throw error;
  }
}

/** Staff cancel it: it leaves every list, and nothing more is sent. */
export async function cancelAppointment(booker: Booker, id: string, now = new Date()): Promise<AppointmentResult> {
  const db = clientFor(booker);
  const found = await changeable(db, id);
  if (!found.ok) return found;
  try {
    const { count } = await db.appointment.updateMany({
      where: { id, visitId: null, cancelledAt: null },
      data: { cancelledAt: now, cancelledByName: booker.name },
    });
    return count === 1 ? { ok: true } : fail("settled");
  } catch (error) {
    if (settledMeanwhile(error)) return fail("settled");
    throw error;
  }
}

// ----------------------------------------------------------------- lists

const LISTED = {
  id: true,
  branchId: true,
  day: true,
  half: true,
  work: true,
  problem: true,
  status: true,
  inviteeName: true,
  invitedVia: true,
  answeredVia: true,
  answerRecordedByName: true,
  visitId: true,
  cancelledAt: true,
  createdByName: true,
  car: { select: { id: true, plate: true } },
} as const;

async function withState<T extends Parameters<typeof appointmentState>[0] & { id: string; branchId: string }>(
  db: StaffDb,
  rows: T[],
  now: Date,
) {
  // Branch names, and which came from a driver's own request (issue 30), are
  // read directly: a Branch-scoped table cannot be reached through a
  // relation by anyone but a Manager (lib/access.ts).
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const names = new Map(branches.map((branch) => [branch.id, branch.name]));
  const asked =
    rows.length === 0
      ? []
      : await db.appointmentRequest.findMany({
          where: { appointmentId: { in: rows.map((row) => row.id) } },
          select: { appointmentId: true },
        });
  const fromRequest = new Set(asked.map((request) => request.appointmentId));
  return rows.map((row) => ({
    ...row,
    state: appointmentState(row, now),
    branchName: names.get(row.branchId) ?? "",
    /** A driver asked for it on LINE: its invitee is whoever asked, holder or not. */
    fromRequest: fromRequest.has(row.id),
  }));
}

const byDay = <T extends { day: Date; half: HalfDay }>(rows: T[]) =>
  rows.sort((x, y) => x.day.getTime() - y.day.getTime() || (x.half === y.half ? 0 : x.half === "MORNING" ? -1 : 1));

/** Today's Appointments for the counter: this person's Branch (a Manager: all). */
export async function todaysAppointments(db: StaffDb, now = new Date()) {
  const today = parseDateInput(todayInput(now))!;
  const rows = await db.appointment.findMany({ where: { day: today, cancelledAt: null }, select: LISTED });
  return withState(db, byDay(rows), now);
}

/**
 * Every Appointment still to come or missed, earliest first: the waiting and
 * missed ones to phone or rebook, and the confirmed ones.
 */
export async function openAppointments(db: StaffDb, now = new Date()) {
  const rows = await db.appointment.findMany({ where: { visitId: null, cancelledAt: null }, select: LISTED });
  return withState(db, byDay(rows), now);
}

/**
 * The Appointment a car has to come at this person's Branch, for opening its
 * Visit: one not arrived and not cancelled, whatever its day, since a car
 * may come early or after missing it.
 */
export async function appointmentOfCar(db: StaffDb, carId: string, branchId?: string | null) {
  return db.appointment.findFirst({
    where: { carId, visitId: null, cancelledAt: null, ...(branchId ? { branchId } : {}) },
    select: { id: true, branchId: true, day: true, half: true, work: true, problem: true, repairTypeId: true },
  });
}

/** Which of these cars have an Appointment to come, in reach of this person. */
export async function appointmentsOfCars(db: StaffDb, carIds: string[]) {
  if (carIds.length === 0) return new Map<string, { id: string; day: Date; half: HalfDay }>();
  const rows = await db.appointment.findMany({
    where: { carId: { in: carIds }, visitId: null, cancelledAt: null },
    select: { id: true, carId: true, day: true, half: true },
  });
  return new Map(rows.map((row) => [row.carId, { id: row.id, day: row.day, half: row.half }]));
}

// --------------------------------------------------------------- arrival

type Tx = Parameters<Parameters<TenantDb["$transaction"]>[0]>[0];

/** Thrown inside the Visit's transaction when its Appointment arrived or changed meanwhile. */
export class AppointmentGone extends Error {}

/**
 * Inside the transaction that opens a Visit (lib/visits.ts): the Appointment
 * has arrived, and its planned work goes on the Visit. Workshop-wide, like
 * the rest of that transaction; the Appointment was read through the Clerk's
 * own client first. Throws AppointmentGone when it arrived or was cancelled
 * meanwhile, which rolls the Visit back.
 */
export async function arriveWithVisit(
  tx: Tx,
  opener: Booker,
  appointmentId: string,
  visit: { id: string; carId: string; branchId: string },
) {
  const a = await tx.appointment.findUnique({
    where: { id: appointmentId },
    select: { id: true, carId: true, branchId: true, work: true, repairTypeId: true, visitId: true, cancelledAt: true },
  });
  if (!a || a.carId !== visit.carId || a.branchId !== visit.branchId) throw new AppointmentGone();
  const { count } = await tx.appointment.updateMany({
    where: { id: a.id, visitId: null, cancelledAt: null },
    data: { visitId: visit.id },
  });
  if (count !== 1) throw new AppointmentGone();
  let payer: Payer = "CONTRACT_HOLDER";
  if (a.repairTypeId) {
    const type = await tx.repairType.findUnique({ where: { id: a.repairTypeId }, select: { payer: true } });
    payer = type?.payer ?? payer;
  }
  await tx.workItem.create({
    data: {
      workshopId: opener.workshopId,
      branchId: visit.branchId,
      visitId: visit.id,
      repairTypeId: a.repairTypeId,
      title: a.work,
      payer,
      addedByStaffId: opener.staffId,
      addedByName: opener.name,
    },
  });
}

// ------------------------------------------------------- the driver's side

/** The half-days a driver may ask for instead: the next few days, both halves. */
export function slotsAfter(now: Date, current?: { day: Date; half: HalfDay }): Slot[] {
  const today = todayInput(now);
  const slots: Slot[] = [];
  for (let i = 1; i <= PICK_DAYS; i++) {
    const dayInput = addDaysInput(today, i);
    const day = parseDateInput(dayInput)!;
    for (const half of HALVES) {
      if (current && toDateInput(current.day) === dayInput && current.half === half) continue;
      slots.push({ day, dayInput, half });
    }
  }
  return slots;
}

/**
 * The Appointment a LINE button names, in any Workshop. Nobody is signed in
 * on a webhook, so this is ONE unscoped read by its id, as lib/line-link.ts
 * does for a link's secret. Everything after it goes through forWorkshop().
 */
async function findForLine(id: string) {
  if (!/^[a-z0-9]{20,40}$/.test(id)) return null;
  return prismaUnscoped.appointment.findUnique({ where: { id }, select: { workshopId: true } });
}

const CARD = {
  id: true,
  revision: true,
  carId: true,
  day: true,
  half: true,
  work: true,
  status: true,
  inviteeDriverId: true,
  inviteeName: true,
  visitId: true,
  cancelledAt: true,
  car: { select: { plate: true } },
  workshop: { select: { name: true } },
} as const;

/**
 * The driver tapped a button on an invitation or appointment card in LINE.
 * `data` is the button's postback data (lib/line-messages.ts). Returns the
 * reply, in Thai.
 *
 * Only the LINE user who stands for the invited Contract Holder on that car
 * now may answer. A button answers only for the day it was sent for: after a
 * rebooking, an older card no longer does anything.
 */
export async function answerFromLine(lineUserId: string, data: string, now = new Date()): Promise<LineMessage[]> {
  const params = new URLSearchParams(data);
  const action = params.get("a");
  if (action !== "ok" && action !== "pick" && action !== "move") return [];
  const gone = [text(lineWords("gone"))];
  const found = await findForLine(params.get("id") ?? "");
  if (!found) return gone;
  const db = forWorkshop(found.workshopId);
  const read = () => db.appointment.findUnique({ where: { id: params.get("id")! }, select: CARD });
  const a = await read();
  if (!a) return gone;
  const card = (row: NonNullable<typeof a>): CardAppointment => ({ ...row, plate: row.car.plate });

  const mine = (await carsForLineUser(found.workshopId, lineUserId)).some(
    (car) => car.carId === a.carId && car.driverId === a.inviteeDriverId,
  );
  if (!a.inviteeDriverId || !mine) return [text(lineWords("notYours"))];

  /** Already confirmed for this day: the card again, and nothing new is recorded. */
  const confirmedAgain = (row: NonNullable<typeof a>) =>
    appointmentState(row, now) === "confirmed"
      ? [text(lineWords("already")), ticket(card(row), row.workshop.name)]
      : gone;

  const revision = Number(params.get("r"));
  if (revision !== a.revision) return confirmedAgain(a);
  const state = appointmentState(a, now);
  if (state !== "waiting" && state !== "confirmed") return gone;

  if (action === "pick") return [pickDay(card(a), slotsAfter(now, a))];

  if (action === "ok") {
    if (a.status === "CONFIRMED") return confirmedAgain(a);
    const { count } = await db.appointment.updateMany({
      where: { id: a.id, revision, status: "WAITING", visitId: null, cancelledAt: null },
      data: { status: "CONFIRMED", answeredAt: now, answeredVia: "LINE" },
    });
    const after = (await read())!;
    if (count !== 1) return confirmedAgain(after);
    return [text(lineWords("thanks", { when: whenText(after.day, after.half) })), ticket(card(after), after.workshop.name)];
  }

  // Another day: one of the half-days offered, or any not yet over in the next two weeks.
  const dayInput = params.get("d") ?? "";
  const day = parseDateInput(dayInput);
  const half: HalfDay = params.get("h") === "pm" ? "AFTERNOON" : "MORNING";
  const latest = parseDateInput(addDaysInput(todayInput(now), MAX_MOVE_DAYS))!;
  if (!day || halfDayEnds(day, half) <= now || day > latest) return [text(lineWords("badSlot"))];
  try {
    const { count } = await db.appointment.updateMany({
      where: { id: a.id, revision, visitId: null, cancelledAt: null },
      data: { day, half, status: "CONFIRMED", revision: revision + 1, answeredAt: now, answeredVia: "LINE", answerRecordedByName: null },
    });
    const after = (await read())!;
    if (count !== 1) return confirmedAgain(after);
    return [text(lineWords("moved", { when: whenText(after.day, after.half) })), ticket(card(after), after.workshop.name)];
  } catch (error) {
    if (settledMeanwhile(error)) return gone;
    throw error;
  }
}
