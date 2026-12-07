import type { StaffDb } from "@/lib/access";
import {
  clientFor,
  halfDayEnds,
  parseSlot,
  parseWork,
  sendInvitation,
  settledMeanwhile,
  slotsAfter,
  type AppointmentResult,
  type Booker,
} from "@/lib/appointments";
import { prismaUnscoped } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { addDaysInput, formatDayShort, parseDateInput, todayInput, toDateInput } from "@/lib/dates";
import type { HalfDay } from "@/lib/generated/prisma/enums";
import { carsForLineUser, lineUserFor } from "@/lib/line-link";
import {
  lineWords,
  plateText,
  text,
  ticket,
  whenText,
  type LineMessage,
  type LinePush,
  type Slot,
} from "@/lib/line-messages";
import { forWorkshop, type TenantDb } from "@/lib/tenant";

/**
 * A driver asks for a repair day on LINE, and staff answer (issue 30,
 * decisions 33 and 40; CONTEXT.md: Appointment).
 *
 * In LINE, a linked person taps "ขอนัดซ่อม" (or types it) and picks one of
 * their cars, the Branch, a day and its half, then types the problem. Until
 * they type it the request is a DRAFT that no one else sees; then it is
 * PENDING, in front of the Sales and Clerk of the Branch they picked and of
 * the Manager. It is only a request: staff confirm the day asked for, which
 * makes a confirmed Appointment, or offer another day, which makes one that
 * waits for the driver's answer like any invitation (lib/appointments.ts),
 * or say they cannot take it. The driver is told each answer on LINE.
 *
 * Only the car's Contract Holder and its regular Drivers, linked on LINE,
 * can ask for it (carsForLineUser()). The made Appointment names the person
 * who asked, so they are the one who can answer it in LINE.
 *
 * The driver's side has nobody signed in: it finds who the LINE user is with
 * ONE unscoped read of their standing links, then works with forWorkshop().
 * Staff work through their own client, which keeps them to their Branch.
 *
 * The database holds what overlapping requests could break: one DRAFT per
 * person, one PENDING request per car, one Appointment per car still to come
 * (lib/appointments.ts), and an answered request never changes again
 * (prisma/migrations/*_appointment_requests).
 */

/** How long a picked day waits for the problem to be typed. */
export const DRAFT_LIFETIME_MS = 30 * 60 * 1000;
/** How far ahead a driver may ask. */
const MAX_ASK_DAYS = 14;
const MAX_PROBLEM = 500;
/** LINE shows at most 13 quick-reply buttons. */
const QUICK_REPLIES = 13;

/** What a person types in LINE to ask for a day, as well as tapping the button. */
const ASK_WORDS = new Set(["ขอนัดซ่อม", "ขอนัด", "นัดซ่อม"]);

const squash = (input: string) => input.trim().replace(/\s+/g, " ");

/** Whether a typed message asks for a repair day. */
export const isAskWords = (typed: string) => ASK_WORDS.has(squash(typed));

/** The button that starts a request, offered under some replies. */
export function askQuickReply(): LineMessage {
  return {
    items: [
      {
        type: "action",
        action: { type: "postback", label: lineWords("askButton"), data: "a=ask", displayText: lineWords("askButton") },
      },
    ],
  };
}

// --------------------------------------------------------- the driver's side

type MyCar = { workshopId: string; carId: string; plate: string; driverId: string };

/**
 * Who this LINE user stands for, in which Workshop. ONE unscoped read of
 * their standing links, since nobody is signed in on a webhook; everything
 * after it goes through forWorkshop().
 */
async function identitiesOf(lineUserId: string) {
  if (!lineUserId) return [];
  return prismaUnscoped.lineLink.findMany({
    where: { lineUserId, usedAt: { not: null }, unlinkedAt: null },
    select: { workshopId: true, driverId: true },
    distinct: ["workshopId", "driverId"],
  });
}

/** The cars this LINE user may ask a day for now, in every Workshop they are linked in. */
async function myCars(lineUserId: string): Promise<MyCar[]> {
  const workshops = [...new Set((await identitiesOf(lineUserId)).map((row) => row.workshopId))];
  const cars: MyCar[] = [];
  for (const workshopId of workshops) {
    for (const car of await carsForLineUser(workshopId, lineUserId)) cars.push({ ...car, workshopId });
  }
  return cars;
}

/** Why this car cannot be asked for now: it has an Appointment to come, or a request waiting. */
async function blockedFor(db: TenantDb, carId: string, plate: string): Promise<LineMessage[] | null> {
  const booked = await db.appointment.findFirst({
    where: { carId, visitId: null, cancelledAt: null },
    select: { day: true, half: true },
  });
  if (booked) return [text(lineWords("askBooked", { plate: plateText(plate), when: whenText(booked.day, booked.half) }))];
  const pending = await db.appointmentRequest.count({ where: { carId, status: "PENDING" } });
  if (pending > 0) return [text(lineWords("askPending", { plate: plateText(plate) }))];
  return null;
}

type Button = { label: string; data: string; displayText: string };

/**
 * A prompt with its choices as quick replies. LINE shows at most 13, so a
 * longer list comes in pages: 12 choices and "ถัดไป", whose data is
 * `more(page + 1)`.
 */
function quick(prompt: string, buttons: Button[], page = 0, more?: (page: number) => string) {
  let shown = buttons.slice(0, QUICK_REPLIES);
  if (more && buttons.length > QUICK_REPLIES) {
    const size = QUICK_REPLIES - 1;
    const pages = Math.ceil(buttons.length / size);
    const at = Math.min(Math.max(page, 0), pages - 1);
    shown = buttons.slice(at * size, at * size + size);
    const next = lineWords("askMore");
    shown.push({ label: next, data: more((at + 1) % pages), displayText: next });
  }
  return text(prompt, {
    items: shown.map((button) => ({
      type: "action",
      action: { type: "postback", label: button.label.slice(0, 20), data: button.data, displayText: button.displayText },
    })),
  });
}

const pageOf = (value: string | null) => Math.max(0, Number(value) || 0);

/** "จ. 8 ธ.ค. เช้า", as the buttons for another day say it. */
const slotLabel = (slot: Slot) =>
  `${formatDayShort(slot.day, "th")} ${slot.half === "MORNING" ? lineWords("morningShort") : lineWords("afternoonShort")}`;

/**
 * The driver tapped "ขอนัดซ่อม", or one of the buttons after it. `data` is
 * the postback data: a=ask, then c (the car), b (the Branch), d and h (the
 * day and half) as they are picked. Each step is checked again, so an old or
 * altered button asks for nothing it should not. Returns the reply, in Thai.
 */
export async function askFromLine(lineUserId: string, data: string, now = new Date()): Promise<LineMessage[]> {
  const params = new URLSearchParams(data);
  if (params.get("a") !== "ask") return [];
  const cars = await myCars(lineUserId);
  if (cars.length === 0) return [text(lineWords("askNotLinked"))];

  // 1. The car.
  const carId = params.get("c");
  let car: MyCar | undefined;
  if (!carId) {
    if (cars.length > 1) {
      return [
        quick(
          lineWords("askCar"),
          cars.map((one) => ({ label: plateText(one.plate), data: `a=ask&c=${one.carId}`, displayText: plateText(one.plate) })),
          pageOf(params.get("p")),
          (page) => `a=ask&p=${page}`,
        ),
      ];
    }
    car = cars[0];
  } else {
    car = cars.find((one) => one.carId === carId);
  }
  if (!car) return [text(lineWords("askCarNotYours"))];
  const plate = plateText(car.plate);
  const db = forWorkshop(car.workshopId);
  const blocked = await blockedFor(db, car.carId, car.plate);
  if (blocked) return blocked;

  // 2. The Branch (decision 40).
  const branches = await db.branch.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const branchId = params.get("b");
  let branch: { id: string; name: string } | undefined;
  if (!branchId) {
    if (branches.length > 1) {
      return [
        quick(
          lineWords("askBranch", { plate }),
          branches.map((one) => ({ label: one.name, data: `a=ask&c=${car.carId}&b=${one.id}`, displayText: one.name })),
          pageOf(params.get("p")),
          (page) => `a=ask&c=${car.carId}&p=${page}`,
        ),
      ];
    }
    branch = branches[0];
  } else {
    branch = branches.find((one) => one.id === branchId);
  }
  if (!branch) return [text(lineWords("askAgain"), askQuickReply())];

  // 3. The day and half.
  const dayInput = params.get("d");
  if (!dayInput) {
    return [
      quick(
        lineWords("askDay", { plate, branch: branch.name }),
        slotsAfter(now).map((slot) => ({
          label: slotLabel(slot),
          data: `a=ask&c=${car.carId}&b=${branch.id}&d=${slot.dayInput}&h=${slot.half === "MORNING" ? "am" : "pm"}`,
          displayText: lineWords("pickedText", { when: whenText(slot.day, slot.half) }),
        })),
      ),
    ];
  }
  const day = parseDateInput(dayInput);
  const half: HalfDay = params.get("h") === "pm" ? "AFTERNOON" : "MORNING";
  const latest = parseDateInput(addDaysInput(todayInput(now), MAX_ASK_DAYS))!;
  if (!day || halfDayEnds(day, half) <= now || day > latest) return [text(lineWords("askAgain"), askQuickReply())];

  // 4. Wait for the problem: a DRAFT, replacing any this LINE user left
  // unsent, in this Workshop or any other they are linked in.
  for (const other of await identitiesOf(lineUserId)) {
    if (other.workshopId === car.workshopId) continue;
    await forWorkshop(other.workshopId).appointmentRequest.deleteMany({
      where: { driverId: other.driverId, status: "DRAFT" },
    });
  }
  const driver = await db.driver.findUnique({ where: { id: car.driverId }, select: { name: true } });
  try {
    await db.$transaction(async (tx) => {
      await tx.appointmentRequest.deleteMany({ where: { driverId: car.driverId, status: "DRAFT" } });
      await tx.appointmentRequest.create({
        data: {
          workshopId: car.workshopId,
          branchId: branch.id,
          carId: car.carId,
          driverId: car.driverId,
          driverName: driver?.name ?? "",
          day,
          half,
          createdAt: now,
        },
      });
    });
  } catch (error) {
    // The same tap, delivered twice at once: the other delivery made it.
    if (!isUniqueViolation(error)) throw error;
  }
  return [text(lineWords("askProblem", { when: whenText(day, half), branch: branch.name }))];
}

/**
 * A message the driver typed, when it is not a link's secret: the problem
 * for the day they just picked, which sends the request to staff. Nothing
 * happens, and nothing is replied, when they have no request waiting for it.
 */
export async function problemFromLine(lineUserId: string, typed: string, now = new Date()): Promise<LineMessage[]> {
  // The day picked last, wherever: a person linked in two Workshops types
  // the problem for the request they just made.
  type Draft = NonNullable<Awaited<ReturnType<typeof findDraft>>>;
  let latest: { workshopId: string; draft: Draft } | null = null;
  for (const { workshopId, driverId } of await identitiesOf(lineUserId)) {
    const draft = await findDraft(workshopId, driverId, now);
    if (draft && (!latest || draft.createdAt > latest.draft.createdAt)) latest = { workshopId, draft };
  }
  if (!latest) return [];
  return send(forWorkshop(latest.workshopId), latest.workshopId, lineUserId, latest.draft, typed, now);
}

/** This person's unsent request in one Workshop, while it still waits for the problem. */
function findDraft(workshopId: string, driverId: string, now: Date) {
  return forWorkshop(workshopId).appointmentRequest.findFirst({
    where: { driverId, status: "DRAFT", createdAt: { gt: new Date(now.getTime() - DRAFT_LIFETIME_MS) } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      carId: true,
      driverId: true,
      day: true,
      half: true,
      car: { select: { plate: true } },
      branch: { select: { name: true, active: true } },
      createdAt: true,
    },
  });
}

async function send(
  db: TenantDb,
  workshopId: string,
  lineUserId: string,
  draft: {
    id: string;
    carId: string;
    driverId: string;
    day: Date;
    half: HalfDay;
    car: { plate: string };
    branch: { name: string; active: boolean };
  },
  typed: string,
  now: Date,
): Promise<LineMessage[]> {
  const drop = () => db.appointmentRequest.deleteMany({ where: { id: draft.id, status: "DRAFT" } });
  const problem = squash(typed);
  if (!problem) return [];
  if (problem.length > MAX_PROBLEM) return [text(lineWords("askProblemTooLong", { max: MAX_PROBLEM }))];

  // Checked again: they may have stopped driving the car, or it was booked, meanwhile.
  const mine = (await carsForLineUser(workshopId, lineUserId)).some(
    (car) => car.carId === draft.carId && car.driverId === draft.driverId,
  );
  if (!mine) {
    await drop();
    return [text(lineWords("askCarNotYours"))];
  }
  const blocked = await blockedFor(db, draft.carId, draft.car.plate);
  if (blocked) {
    await drop();
    return blocked;
  }
  if (!draft.branch.active || halfDayEnds(draft.day, draft.half) <= now) {
    await drop();
    return [text(lineWords("askAgain"), askQuickReply())];
  }
  try {
    const { count } = await db.appointmentRequest.updateMany({
      where: { id: draft.id, status: "DRAFT" },
      data: { status: "PENDING", problem, sentAt: now },
    });
    // Sent meanwhile by the same message delivered twice.
    if (count !== 1) return [];
  } catch (error) {
    // Another request for this car was sent a moment ago.
    if (!isUniqueViolation(error)) throw error;
    await drop();
    return [text(lineWords("askPending", { plate: plateText(draft.car.plate) }))];
  }
  return [
    text(
      lineWords("askSent", {
        plate: plateText(draft.car.plate),
        when: whenText(draft.day, draft.half),
        branch: draft.branch.name,
        problem,
      }),
    ),
  ];
}

// ------------------------------------------------------------ staff's side

/** The requests waiting for this person's answer: their Branch's (a Manager: every Branch), oldest first. */
export async function pendingRequests(db: StaffDb) {
  const rows = await db.appointmentRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { sentAt: "asc" },
    select: {
      id: true,
      branchId: true,
      day: true,
      half: true,
      problem: true,
      driverName: true,
      sentAt: true,
      car: { select: { id: true, plate: true } },
    },
  });
  // Branch names are read directly: a Branch-scoped table cannot be reached
  // through a relation by anyone but a Manager (lib/access.ts).
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const names = new Map(branches.map((branch) => [branch.id, branch.name]));
  return rows.map((row) => ({ ...row, branchName: names.get(row.branchId) ?? "" }));
}

/** How many requests wait for this person's answer, for the counter. */
export async function countPendingRequests(db: StaffDb) {
  return db.appointmentRequest.count({ where: { status: "PENDING" } });
}

/** Rolls the Appointment back when the request was answered by someone else meanwhile. */
class AnsweredMeanwhile extends Error {}

export type Told = "LINE" | "PHONE";

type WorkInput = { repairTypeId?: string; work?: string };

/**
 * Make the request's Appointment and mark it answered, in one transaction:
 * if two staff answer at once, one wins and the other changes nothing.
 */
async function answerWithAppointment(
  booker: Booker,
  id: string,
  kind: "CONFIRMED" | "OFFERED",
  slot: { day?: string; half?: string } | null,
  input: WorkInput,
  now: Date,
): Promise<AppointmentResult<{ appointmentId: string; asked: { day: Date; half: HalfDay } }>> {
  const db = clientFor(booker);
  const request = await db.appointmentRequest.findUnique({
    where: { id },
    select: { id: true, status: true, branchId: true, carId: true, driverId: true, driverName: true, day: true, half: true, problem: true },
  });
  if (!request) return { ok: false, error: "notFound" };
  if (request.status !== "PENDING") return { ok: false, error: "requestAnswered" };
  const branch = await db.branch.findUnique({ where: { id: request.branchId }, select: { active: true } });
  if (!branch?.active) return { ok: false, error: "branchClosed" };

  const when = slot
    ? parseSlot(slot.day ?? "", slot.half ?? "", now)
    : parseSlot(toDateInput(request.day), request.half, now);
  if (!when.ok) return when;
  if (slot && toDateInput(when.day) === toDateInput(request.day) && when.half === request.half) {
    return { ok: false, error: "sameDay" };
  }
  const planned = await parseWork(db, input);
  if (!planned.ok) return planned;

  try {
    const appointmentId = await db.$transaction(async (tx) => {
      const appointment = await tx.appointment.create({
        data: {
          workshopId: booker.workshopId,
          branchId: request.branchId,
          carId: request.carId,
          day: when.day,
          half: when.half,
          work: planned.work,
          repairTypeId: planned.repairTypeId,
          problem: request.problem,
          // The person who asked is the one invited, and the one who may
          // answer or change it in LINE.
          inviteeDriverId: request.driverId,
          inviteeName: request.driverName,
          invitedVia: "PHONE",
          invitedAt: now,
          ...(kind === "CONFIRMED" ? { status: "CONFIRMED" as const, answeredAt: now, answeredVia: "LINE" as const } : {}),
          createdByStaffId: booker.staffId,
          createdByName: booker.name,
        },
        select: { id: true },
      });
      const { count } = await tx.appointmentRequest.updateMany({
        where: { id, status: "PENDING" },
        data: { status: kind, appointmentId: appointment.id, answeredAt: now, answeredByName: booker.name },
      });
      if (count !== 1) throw new AnsweredMeanwhile();
      return appointment.id;
    });
    return { ok: true, appointmentId, asked: { day: request.day, half: request.half } };
  } catch (error) {
    if (error instanceof AnsweredMeanwhile || settledMeanwhile(error)) {
      // Either the request was answered meanwhile, or the car got an
      // Appointment to come from somewhere else.
      const now2 = await db.appointmentRequest.findUnique({ where: { id }, select: { status: true } });
      return { ok: false, error: now2?.status === "PENDING" ? "alreadyBooked" : "requestAnswered" };
    }
    throw error;
  }
}

/**
 * Sales or the Clerk confirms the day the driver asked for. That makes a
 * confirmed Appointment, and the driver gets its card on LINE. "PHONE" when
 * LINE did not take it: staff then phone the driver.
 */
export async function confirmRequest(
  booker: Booker,
  id: string,
  input: WorkInput,
  push: LinePush,
  now = new Date(),
): Promise<AppointmentResult<{ told: Told }>> {
  const answered = await answerWithAppointment(booker, id, "CONFIRMED", null, input, now);
  if (!answered.ok) return answered;
  return { ok: true, told: await sendConfirmed(booker.workshopId, answered.appointmentId, push) };
}

/**
 * Sales or the Clerk offers another day. That makes an Appointment waiting
 * for the driver's answer, and its invitation goes to them on LINE, where
 * they accept it or pick again (answerFromLine()).
 */
export async function offerOtherDay(
  booker: Booker,
  id: string,
  input: WorkInput & { day: string; half: string },
  push: LinePush,
  now = new Date(),
): Promise<AppointmentResult<{ told: Told }>> {
  const answered = await answerWithAppointment(booker, id, "OFFERED", { day: input.day, half: input.half }, input, now);
  if (!answered.ok) return answered;
  const lead = text(lineWords("offeredLead", { asked: whenText(answered.asked.day, answered.asked.half) }));
  return { ok: true, told: await sendInvitation(booker.workshopId, answered.appointmentId, push, [lead]) };
}

/**
 * Sales or the Clerk cannot take it, for instance when the car was booked
 * meanwhile: the request is closed without an Appointment and the driver is
 * asked on LINE to call the workshop.
 */
export async function closeRequest(
  booker: Booker,
  id: string,
  push: LinePush,
  now = new Date(),
): Promise<AppointmentResult<{ told: Told }>> {
  const db = clientFor(booker);
  const request = await db.appointmentRequest.findUnique({
    where: { id },
    select: { status: true, carId: true, driverId: true, day: true, half: true, car: { select: { plate: true } } },
  });
  if (!request) return { ok: false, error: "notFound" };
  try {
    const { count } = await db.appointmentRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "CLOSED", answeredAt: now, answeredByName: booker.name },
    });
    if (count !== 1) return { ok: false, error: "requestAnswered" };
  } catch (error) {
    if (settledMeanwhile(error)) return { ok: false, error: "requestAnswered" };
    throw error;
  }
  const lineUserId = await lineUserFor(booker.workshopId, request.carId, request.driverId);
  const words = lineWords("closedLead", { plate: plateText(request.car.plate), when: whenText(request.day, request.half) });
  const sent = lineUserId ? await push(lineUserId, [text(words)]) : false;
  return { ok: true, told: sent ? "LINE" : "PHONE" };
}

/**
 * Send the card of a confirmed Appointment to the person who asked for it,
 * and record that LINE took it. Workshop-wide on purpose: the LINE user is a
 * secret no staff client returns. It writes only `invitedVia` of this
 * Appointment, and only while it is still the same booking.
 */
async function sendConfirmed(workshopId: string, appointmentId: string, push: LinePush): Promise<Told> {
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
      workshop: { select: { name: true } },
    },
  });
  if (!a?.inviteeDriverId) return "PHONE";
  const lineUserId = await lineUserFor(workshopId, a.carId, a.inviteeDriverId);
  if (!lineUserId) return "PHONE";
  const sent = await push(lineUserId, [
    text(lineWords("confirmedLead", { when: whenText(a.day, a.half) })),
    ticket({ ...a, plate: a.car.plate }, a.workshop.name),
  ]);
  if (!sent) return "PHONE";
  const { count } = await db.appointment.updateMany({
    where: { id: a.id, revision: a.revision, visitId: null, cancelledAt: null },
    data: { invitedVia: "LINE" },
  });
  return count === 1 ? "LINE" : "PHONE";
}

