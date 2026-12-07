import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import {
  answerFromLine,
  appointmentOfCar,
  appointmentState,
  cancelAppointment,
  halfDayEnds,
  makeAppointment,
  openAppointments,
  rebookAppointment,
  recordPhoneAnswer,
  slotsAfter,
  todaysAppointments,
  type Booker,
} from "@/lib/appointments";
import { addRegularDriver, changeContractHolder, createCar, createCooperative, getCar } from "@/lib/cars";
import { addDaysInput, parseDateInput, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { isCheckViolation } from "@/lib/db-errors";
import { createLineLink, redeemLineLink } from "@/lib/line-link";
import { invitation, ticket, type LineMessage, type LinePush } from "@/lib/line-messages";
import { handleLineWebhook } from "@/lib/line-webhook";
import { can } from "@/lib/permissions";
import { openVisit } from "@/lib/visits";
import th from "@/messages/th.json";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 29: Sales or the Clerk makes an Appointment and the driver answers on
 * LINE. One test or more per rule and per "Done when" line. Every person,
 * car and LINE user here is made up, and nothing is sent to LINE: a fake
 * push records what would have gone.
 */

const run = `ap-${Date.now()}`;
let f: Fixture;
let coopId: string;
let repairTypeId: string;
let plates = 0;
let lineUsers = 0;

const SECRET = "made-up-channel-secret";
const words = th.appointments.line;
const as = (who: Fixture["clerkA"]): Booker => ({ ...f.actor(who), staffId: who.id, name: who.name });
const newLineUser = () => `U${run}-${++lineUsers}`;

const NOW = new Date();
const TODAY = todayInput(NOW);
const TOMORROW = addDaysInput(TODAY, 1);
const IN_TWO_DAYS = addDaysInput(TODAY, 2);
const day = (input: string) => parseDateInput(input)!;

/** A fake LINE that takes every push, and remembers it. */
function fakePush(works = true) {
  const sent: { to: string; messages: LineMessage[] }[] = [];
  const push: LinePush = async (to, messages) => {
    sent.push({ to, messages });
    return works;
  };
  return { push, sent };
}

/** A car with a Contract Holder and one regular Driver, all made up. */
async function car() {
  const db = forStaff(f.actor(f.clerkA));
  const made = await createCar(db, f.workshopId, { plate: `8ภอ${1000 + ++plates}`, cooperativeId: coopId });
  if (!made.ok) throw new Error(made.error);
  const holder = await changeContractHolder(db, f.workshopId, made.id, { name: `ผู้ถือ ${plates}` }, new Date("2026-01-01"));
  if (!holder.ok) throw new Error(holder.error);
  const regular = await addRegularDriver(db, f.workshopId, made.id, { name: `คนขับ ${plates}` });
  if (!regular.ok) throw new Error(regular.error);
  const people = (await getCar(db, made.id))!;
  return {
    carId: made.id,
    plate: made.plate,
    holderId: people.contract!.driver.id,
    holderName: people.contract!.driver.name,
    regularId: people.regularDrivers[0]!.driver.id,
  };
}

/** Link a person's LINE to a car, as issue 28 does. */
async function linkLine(carId: string, driverId: string, lineUserId = newLineUser()) {
  const made = await createLineLink(as(f.clerkA), carId, driverId);
  if (!made.ok) throw new Error(made.error);
  const used = await redeemLineLink(made.token, lineUserId);
  if (!used.ok) throw new Error(used.reason);
  return lineUserId;
}

async function book(
  who: Fixture["clerkA"],
  carId: string,
  input: Partial<Parameters<typeof makeAppointment>[1]> = {},
  push: LinePush = fakePush().push,
) {
  const made = await makeAppointment(
    as(who),
    { carId, day: TOMORROW, half: "MORNING", work: "เปลี่ยนถ่ายน้ำมันเครื่อง", ...input },
    push,
    NOW,
  );
  if (!made.ok) throw new Error(made.error);
  return made;
}

const row = (id: string) => prismaUnscoped.appointment.findUniqueOrThrow({ where: { id } });

/** One LINE webhook call, signed as LINE signs it. */
async function webhook(events: unknown[]) {
  const raw = JSON.stringify({ destination: "Uworkshop", events });
  const signature = createHmac("sha256", SECRET).update(raw).digest("base64");
  const sent: { replyToken: string; messages: LineMessage[] }[] = [];
  const status = await handleLineWebhook(raw, signature, {
    secret: SECRET,
    reply: async (replyToken, messages) => {
      sent.push({ replyToken, messages });
    },
  });
  return { status, sent };
}

const tap = (userId: string, data: string, replyToken = "r-tap") => ({
  type: "postback",
  replyToken,
  source: { type: "user", userId },
  postback: { data },
});

/** The postback data of a card's buttons, in order. */
function buttons(message: LineMessage): string[] {
  const footer = (message.contents as { footer: { contents: { action: { data: string } }[] } }).footer;
  return footer.contents.map((button) => button.action.data);
}

/** Every text in a message, flex or plain, for reading what the driver sees. */
function texts(message: unknown): string[] {
  if (Array.isArray(message)) return message.flatMap(texts);
  if (message && typeof message === "object") {
    const object = message as Record<string, unknown>;
    return [
      ...(typeof object.text === "string" ? [object.text] : []),
      ...(typeof object.label === "string" ? [object.label] : []),
      ...(typeof object.altText === "string" ? [object.altText] : []),
      ...Object.entries(object)
        .filter(([key]) => key !== "text" && key !== "label" && key !== "altText")
        .flatMap(([, value]) => texts(value)),
    ];
  }
  return [];
}

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, `${run} สหกรณ์`);
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const group = await prismaUnscoped.repairGroup.create({ data: { workshopId: f.workshopId, name: "ช่วงล่าง" } });
  const type = await prismaUnscoped.repairType.create({
    data: {
      workshopId: f.workshopId,
      groupId: group.id,
      name: "เปลี่ยนโช้คอัพหน้า",
      payer: "COOPERATIVE",
      suggestedPriceSatang: 250_000,
    },
  });
  repairTypeId = type.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("Sales or the Clerk makes an Appointment: a day, a half-day, the work and the problem", () => {
  it("Sales books a car at their Branch, with the problem the driver reports", async () => {
    const c = await car();
    const made = await book(f.salesA, c.carId, { half: "AFTERNOON", problem: "  มีเสียงดัง   ตอนเบรก " });
    const a = await row(made.id);
    expect(a).toMatchObject({
      branchId: f.branchA.id,
      carId: c.carId,
      day: day(TOMORROW),
      half: "AFTERNOON",
      work: "เปลี่ยนถ่ายน้ำมันเครื่อง",
      problem: "มีเสียงดัง ตอนเบรก",
      status: "WAITING",
      createdByStaffId: f.salesA.id,
      visitId: null,
    });
  });

  it("the Clerk books one from the Repair Type list, which names the work", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId, { repairTypeId, work: "ignored" });
    expect(await row(made.id)).toMatchObject({ work: "เปลี่ยนโช้คอัพหน้า", repairTypeId });
  });

  it("has no hour, and no limit per half-day", async () => {
    // Only a day and a half: the schema has no time of day.
    const fields = Object.keys(await row((await book(f.clerkA, (await car()).carId)).id));
    expect(fields.filter((name) => /hour|time|slot/i.test(name))).toEqual([]);
    // Many cars on the same half-day.
    for (let i = 0; i < 4; i++) await book(f.salesA, (await car()).carId, { day: IN_TWO_DAYS, half: "MORNING" });
    const same = await prismaUnscoped.appointment.count({
      where: { workshopId: f.workshopId, day: day(IN_TWO_DAYS), half: "MORNING" },
    });
    expect(same).toBeGreaterThanOrEqual(4);
  });

  it("refuses a missing day or work, a half-day already over, and a Manager who names no Branch", async () => {
    const c = await car();
    const base = { carId: c.carId, day: TOMORROW, half: "MORNING", work: "x" };
    const yesterday = addDaysInput(TODAY, -1);
    const cases = [
      [as(f.clerkA), { ...base, day: "" }, "invalidDay"],
      [as(f.clerkA), { ...base, half: "EVENING" }, "invalidDay"],
      [as(f.clerkA), { ...base, day: yesterday }, "dayPast"],
      [as(f.clerkA), { ...base, work: "   " }, "required"],
      [as(f.clerkA), { ...base, work: "ก".repeat(121) }, "workTooLong"],
      [as(f.clerkA), { ...base, problem: "ก".repeat(501) }, "problemTooLong"],
      [as(f.clerkA), { ...base, carId: "no-such-car" }, "notFound"],
      [as(f.manager), base, "branchRequired"],
    ] as const;
    for (const [who, input, error] of cases) {
      expect(await makeAppointment(who, input, fakePush().push, NOW), error).toEqual({ ok: false, error });
    }
    // This morning is over once it is past noon in Bangkok.
    const afternoon = new Date(halfDayEnds(day(TODAY), "MORNING").getTime() + 60_000);
    expect(await makeAppointment(as(f.clerkA), { ...base, day: TODAY }, fakePush().push, afternoon)).toEqual({
      ok: false,
      error: "dayPast",
    });
    const manager = await makeAppointment(as(f.manager), { ...base, branchId: f.branchB.id }, fakePush().push, NOW);
    expect(manager.ok).toBe(true);
  });

  it("a car has one Appointment still to come, even when two are made at once", async () => {
    const c = await car();
    await book(f.salesA, c.carId);
    expect(await makeAppointment(as(f.clerkA), { carId: c.carId, day: IN_TWO_DAYS, half: "AFTERNOON", work: "x" }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "alreadyBooked",
    });
    // The database holds it, not only the check above.
    const first = await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: c.carId } });
    await expect(
      prismaUnscoped.appointment.create({
        data: {
          workshopId: first.workshopId,
          branchId: first.branchId,
          carId: first.carId,
          day: first.day,
          half: "AFTERNOON",
          work: first.work,
          invitedVia: "PHONE",
          invitedAt: NOW,
          createdByStaffId: first.createdByStaffId,
          createdByName: first.createdByName,
        },
      }),
    ).rejects.toThrow();
  });

  it("a Mechanic or Storekeeper cannot make one", async () => {
    const c = await car();
    for (const who of [f.mechanicA, f.storekeeperA]) {
      await expect(
        makeAppointment(as(who), { carId: c.carId, day: TOMORROW, half: "MORNING", work: "x" }, fakePush().push, NOW),
      ).rejects.toThrow(AccessError);
    }
  });
});

describe("Sales can do this and nothing else, and sees no prices", () => {
  it("making Appointments is one of only three things Sales may do", () => {
    expect(can("SALES", "appointment.make")).toBe(true);
    for (const permission of ["visit.open", "visit.view", "price.view", "counter.view", "car.manage"] as const) {
      expect(can("SALES", permission), permission).toBe(false);
    }
  });

  it("Sales reads the Repair Types to book from, without their prices, and no Visit or work", async () => {
    const db = forStaff(f.actor(f.salesA));
    const type = await db.repairType.findUnique({ where: { id: repairTypeId } });
    expect(type).not.toBeNull();
    expect(type).not.toHaveProperty("suggestedPriceSatang");
    await expect(db.visit.findMany({})).rejects.toThrow(AccessError);
    await expect(db.workItem.findMany({})).rejects.toThrow(AccessError);
  });

  it("Sales sees only their own Branch's Appointments", async () => {
    const c = await car();
    const other = await makeAppointment(
      as(f.manager),
      { carId: c.carId, branchId: f.branchB.id, day: TOMORROW, half: "MORNING", work: "x" },
      fakePush().push,
      NOW,
    );
    if (!other.ok) throw new Error(other.error);
    const listed = (await openAppointments(forStaff(f.actor(f.salesA)), NOW)).map((a) => a.id);
    expect(listed).not.toContain(other.id);
    expect(await cancelAppointment(as(f.salesA), other.id)).toEqual({ ok: false, error: "notFound" });
  });
});

describe("the invitation goes to the car's Contract Holder at that time, on LINE if linked", () => {
  it("a linked Contract Holder gets it on LINE, in Thai, with two answers", async () => {
    const c = await car();
    const holderLine = await linkLine(c.carId, c.holderId);
    const line = fakePush();
    const made = await book(f.salesA, c.carId, {}, line.push);
    expect(made.invitedVia).toBe("LINE");
    expect(line.sent).toHaveLength(1);
    expect(line.sent[0]!.to).toBe(holderLine);
    const said = texts(line.sent[0]!.messages);
    expect(said).toContain(words.ok);
    expect(said).toContain(words.pick);
    expect(said).toContain(`เรียนคุณ${c.holderName} อู่ขอนัดรถเข้าซ่อมค่ะ`);
    expect(await row(made.id)).toMatchObject({ invitedVia: "LINE", inviteeDriverId: c.holderId, inviteeName: c.holderName });
  });

  it("only the Contract Holder: a linked regular Driver gets nothing, and the Clerk phones", async () => {
    const c = await car();
    await linkLine(c.carId, c.regularId);
    const line = fakePush();
    const made = await book(f.salesA, c.carId, {}, line.push);
    expect(line.sent).toEqual([]);
    expect(made.invitedVia).toBe("PHONE");
    expect(await row(made.id)).toMatchObject({ invitedVia: "PHONE", inviteeDriverId: c.holderId });
  });

  it("not linked, or LINE refused it: nothing claims it was sent, and the Clerk phones", async () => {
    const unlinked = await car();
    expect((await book(f.clerkA, unlinked.carId)).invitedVia).toBe("PHONE");
    const linked = await car();
    await linkLine(linked.carId, linked.holderId);
    const refused = fakePush(false);
    const made = await book(f.clerkA, linked.carId, {}, refused.push);
    expect(refused.sent).toHaveLength(1);
    expect(made.invitedVia).toBe("PHONE");
  });

  it("whoever holds the contract when it is made or rebooked: the old Contract Holder gets nothing", async () => {
    const c = await car();
    const oldLine = await linkLine(c.carId, c.holderId);
    const changed = await changeContractHolder(forStaff(f.actor(f.clerkA)), f.workshopId, c.carId, { name: `ผู้ถือใหม่ ${plates}` }, new Date("2026-06-01"));
    if (!changed.ok) throw new Error(changed.error);
    const holder = (await getCar(forStaff(f.actor(f.clerkA)), c.carId))!.contract!.driver;
    const newLine = await linkLine(c.carId, holder.id);
    const line = fakePush();
    const made = await book(f.clerkA, c.carId, {}, line.push);
    expect(line.sent.map((s) => s.to)).toEqual([newLine]);
    expect(line.sent.map((s) => s.to)).not.toContain(oldLine);
    expect(await row(made.id)).toMatchObject({ inviteeDriverId: holder.id, inviteeName: holder.name });
  });

  it("a car with no Contract Holder is still booked, for the Clerk to phone", async () => {
    const made = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: `8ภอ${1000 + ++plates}`, cooperativeId: coopId });
    if (!made.ok) throw new Error(made.error);
    const booked = await book(f.clerkA, made.id);
    expect(booked.invitedVia).toBe("PHONE");
    expect(await row(booked.id)).toMatchObject({ inviteeDriverId: null, inviteeName: null });
  });
});

describe("the driver accepts or asks for another day", () => {
  async function invited() {
    const c = await car();
    const lineUser = await linkLine(c.carId, c.holderId);
    const line = fakePush();
    const made = await book(f.clerkA, c.carId, {}, line.push);
    const [ok, pick] = buttons(line.sent[0]!.messages[0]!);
    return { ...c, lineUser, id: made.id, ok: ok!, pick: pick! };
  }

  it("tapping สะดวก in LINE confirms it, and the reply is the appointment card", async () => {
    const a = await invited();
    const { status, sent } = await webhook([tap(a.lineUser, a.ok)]);
    expect(status).toBe(200);
    expect(await row(a.id)).toMatchObject({ status: "CONFIRMED", answeredVia: "LINE", answerRecordedByName: null });
    const said = texts(sent[0]!.messages);
    expect(said[0]).toMatch(/^ขอบคุณค่ะ ยืนยันนัดแล้ว พบกันวัน/);
    expect(said).toContain("ใบนัดเข้าซ่อม · ยืนยันแล้ว");
  });

  it("a second tap, or LINE delivering the same tap again, records nothing new", async () => {
    const a = await invited();
    await webhook([tap(a.lineUser, a.ok)]);
    const first = await row(a.id);
    const { sent } = await webhook([tap(a.lineUser, a.ok), tap(a.lineUser, a.ok, "r-again")]);
    expect(await row(a.id)).toEqual(first);
    expect(sent.map((s) => texts(s.messages)[0])).toEqual([words.already, words.already]);
  });

  it("เลือกวันอื่น offers the next days, and picking one moves it there, confirmed", async () => {
    const a = await invited();
    const { sent } = await webhook([tap(a.lineUser, a.pick)]);
    const prompt = sent[0]!.messages[0]! as { text: string; quickReply: { items: { action: { data: string; label: string } }[] } };
    expect(prompt.text).toBe(words.pickPrompt);
    const choices = prompt.quickReply.items.map((item) => item.action);
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.length).toBeLessThanOrEqual(13);
    // Not the day it is already on.
    expect(choices.map((c) => c.data)).not.toContainEqual(expect.stringContaining(`d=${TOMORROW}&h=am`));
    const choice = choices.find((c) => c.data.includes(`d=${IN_TWO_DAYS}&h=pm`))!;
    const moved = await webhook([tap(a.lineUser, choice.data)]);
    expect(await row(a.id)).toMatchObject({ day: day(IN_TWO_DAYS), half: "AFTERNOON", status: "CONFIRMED", answeredVia: "LINE", revision: 2 });
    expect(texts(moved.sent[0]!.messages)[0]).toMatch(/^เลื่อนนัดเป็นวัน.* ช่วงบ่าย แล้วค่ะ$/);
  });

  it("only the invited Contract Holder's LINE may answer", async () => {
    const a = await invited();
    const regularLine = await linkLine(a.carId, a.regularId);
    for (const stranger of [regularLine, newLineUser()]) {
      const { sent } = await webhook([tap(stranger, a.ok)]);
      expect(texts(sent[0]!.messages)).toEqual([words.notYours]);
    }
    expect((await row(a.id)).status).toBe("WAITING");
  });

  it("a button on an older invitation does nothing once staff rebooked it", async () => {
    const a = await invited();
    const rebooked = await rebookAppointment(as(f.clerkA), a.id, { day: IN_TWO_DAYS, half: "AFTERNOON" }, fakePush().push, NOW);
    expect(rebooked).toEqual({ ok: true });
    const { sent } = await webhook([tap(a.lineUser, a.ok)]);
    expect(texts(sent[0]!.messages)).toEqual([words.gone]);
    expect(await row(a.id)).toMatchObject({ status: "WAITING", revision: 2, day: day(IN_TWO_DAYS) });
  });

  it("an unknown or made-up Appointment in a postback changes nothing", async () => {
    const { sent } = await webhook([
      tap(newLineUser(), "a=ok&id=nosuchappointmentatall0&r=1", "r1"),
      tap(newLineUser(), "a=ok&id=../../etc&r=1", "r2"),
      tap(newLineUser(), "a=whatever", "r3"),
    ]);
    expect(sent.map((s) => texts(s.messages))).toEqual([[words.gone], [words.gone]]);
  });

  it("the Clerk phones and records an acceptance, or another day agreed on the phone", async () => {
    const c1 = await car();
    const accepted = await book(f.clerkA, c1.carId);
    expect(await recordPhoneAnswer(as(f.clerkA), accepted.id, { answer: "accept" }, NOW)).toEqual({ ok: true });
    expect(await row(accepted.id)).toMatchObject({ status: "CONFIRMED", answeredVia: "PHONE", answerRecordedByName: f.clerkA.name });

    const c2 = await car();
    const other = await book(f.salesA, c2.carId);
    expect(await recordPhoneAnswer(as(f.salesA), other.id, { answer: "otherDay", day: IN_TWO_DAYS, half: "AFTERNOON" }, NOW)).toEqual({
      ok: true,
    });
    expect(await row(other.id)).toMatchObject({ status: "CONFIRMED", day: day(IN_TWO_DAYS), half: "AFTERNOON", answeredVia: "PHONE" });
    expect(await recordPhoneAnswer(as(f.salesA), other.id, { answer: "otherDay", day: addDaysInput(TODAY, -3), half: "MORNING" }, NOW)).toEqual({
      ok: false,
      error: "dayPast",
    });
  });
});

describe("waiting, confirmed, arrived or missed", () => {
  it("is read from the row: arrived once a Visit is opened for it, missed when its half-day passes", () => {
    const base = { status: "WAITING" as const, day: day(TOMORROW), half: "MORNING" as const, visitId: null, cancelledAt: null };
    expect(appointmentState(base, NOW)).toBe("waiting");
    expect(appointmentState({ ...base, status: "CONFIRMED" }, NOW)).toBe("confirmed");
    expect(appointmentState({ ...base, visitId: "v" }, NOW)).toBe("arrived");
    expect(appointmentState({ ...base, cancelledAt: NOW }, NOW)).toBe("cancelled");
    // The morning ends at noon in Bangkok, the afternoon at midnight.
    const noon = halfDayEnds(day(TOMORROW), "MORNING");
    expect(noon.toISOString()).toBe(`${TOMORROW}T05:00:00.000Z`);
    expect(halfDayEnds(day(TOMORROW), "AFTERNOON").toISOString()).toBe(`${TOMORROW}T17:00:00.000Z`);
    expect(appointmentState(base, new Date(noon.getTime() - 1))).toBe("waiting");
    expect(appointmentState(base, noon)).toBe("missed");
    expect(appointmentState({ ...base, status: "CONFIRMED" }, noon)).toBe("missed");
    expect(appointmentState({ ...base, half: "AFTERNOON" }, noon)).toBe("waiting");
  });

  it("opening a Visit for it marks it arrived, and it then no longer changes", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId);
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "1000", symptom: "นัดเปลี่ยนน้ำมันเครื่อง", appointmentId: made.id });
    if (!opened.ok) throw new Error(opened.error);
    const a = await row(made.id);
    expect(a.visitId).toBe(opened.id);
    expect(appointmentState(a, NOW)).toBe("arrived");
    expect(await rebookAppointment(as(f.clerkA), made.id, { day: IN_TWO_DAYS, half: "MORNING" }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "settled",
    });
    expect(await cancelAppointment(as(f.clerkA), made.id)).toEqual({ ok: false, error: "settled" });
    // The database holds it too.
    const refused = await prismaUnscoped.appointment
      .update({ where: { id: made.id }, data: { half: "AFTERNOON" } })
      .catch((error: unknown) => error);
    expect(isCheckViolation(refused)).toBe(true);
  });

  it("arrives only once, and only with a Visit of its own car", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId);
    const otherCar = await car();
    const otherVisit = await openVisit(as(f.clerkA), { carId: otherCar.carId, mileage: "1", symptom: "x" });
    if (!otherVisit.ok) throw new Error(otherVisit.error);
    const wrongCar = await prismaUnscoped.appointment
      .update({ where: { id: made.id }, data: { visitId: otherVisit.id } })
      .catch((error: unknown) => error);
    expect(isCheckViolation(wrongCar)).toBe(true);
    // Once arrived, a second Visit of the same car cannot take it.
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "1", symptom: "x", appointmentId: made.id });
    if (!opened.ok) throw new Error(opened.error);
    await prismaUnscoped.visit.update({ where: { id: opened.id }, data: f.closedNow() });
    const again = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "2", symptom: "y", appointmentId: made.id });
    expect(again).toEqual({ ok: false, error: "appointmentGone" });
  });

  it("a missed Appointment cannot be answered in LINE any more, only phoned or rebooked", async () => {
    const c = await car();
    const lineUser = await linkLine(c.carId, c.holderId);
    const line = fakePush();
    const made = await book(f.clerkA, c.carId, {}, line.push);
    const [ok] = buttons(line.sent[0]!.messages[0]!);
    const afterIt = new Date(halfDayEnds(day(TOMORROW), "MORNING").getTime() + 60_000);
    expect(texts(await answerFromLine(lineUser, ok!, afterIt))).toEqual([words.gone]);
    expect((await row(made.id)).status).toBe("WAITING");
    const listed = await openAppointments(forStaff(f.actor(f.clerkA)), afterIt);
    expect(listed.find((a) => a.id === made.id)?.state).toBe("missed");
    expect(await rebookAppointment(as(f.clerkA), made.id, { day: IN_TWO_DAYS, half: "MORNING" }, line.push, afterIt)).toEqual({ ok: true });
    expect(appointmentState(await row(made.id), afterIt)).toBe("waiting");
  });
});

describe("a waiting or missed Appointment stays in front of staff; nothing chases the driver", () => {
  it("both stay on the Branch's list until staff answer, rebook or cancel them", async () => {
    const waiting = await book(f.clerkA, (await car()).carId);
    const missed = await book(f.clerkA, (await car()).carId);
    const later = new Date(halfDayEnds(day(TOMORROW), "MORNING").getTime() + 60_000);
    const states = new Map((await openAppointments(forStaff(f.actor(f.clerkA)), later)).map((a) => [a.id, a.state]));
    expect(states.get(waiting.id)).toBe("missed");
    expect(states.get(missed.id)).toBe("missed");
    const beforeIt = new Map((await openAppointments(forStaff(f.actor(f.clerkA)), NOW)).map((a) => [a.id, a.state]));
    expect(beforeIt.get(waiting.id)).toBe("waiting");
    expect(await cancelAppointment(as(f.clerkA), missed.id)).toEqual({ ok: true });
    const after = (await openAppointments(forStaff(f.actor(f.clerkA)), later)).map((a) => a.id);
    expect(after).not.toContain(missed.id);
    expect(after).toContain(waiting.id);
  });

  it("LINE hears from the Workshop only when staff make or rebook one, and in reply", async () => {
    const c = await car();
    const lineUser = await linkLine(c.carId, c.holderId);
    const line = fakePush();
    const made = await book(f.clerkA, c.carId, {}, line.push);
    expect(line.sent).toHaveLength(1);
    // Days pass, the lists are read, it is missed: nothing more is sent.
    const later = new Date(halfDayEnds(day(TOMORROW), "AFTERNOON").getTime() + 86_400_000);
    await openAppointments(forStaff(f.actor(f.clerkA)), later);
    await todaysAppointments(forStaff(f.actor(f.clerkA)), later);
    expect(line.sent).toHaveLength(1);
    // Writing to the account, or adding it, gets no Appointment message.
    const { sent } = await webhook([
      { type: "message", replyToken: "r-text", source: { type: "user", userId: lineUser }, message: { type: "text", text: "นัดผมวันไหน" } },
      { type: "follow", replyToken: "r-follow", source: { type: "user", userId: lineUser } },
    ]);
    expect(sent).toEqual([]);
    await rebookAppointment(as(f.clerkA), made.id, { day: IN_TWO_DAYS, half: "MORNING" }, line.push, NOW);
    expect(line.sent).toHaveLength(2);
  });

  it("a cancelled Appointment leaves the lists and can no longer be answered", async () => {
    const c = await car();
    const lineUser = await linkLine(c.carId, c.holderId);
    const line = fakePush();
    const made = await book(f.clerkA, c.carId, {}, line.push);
    expect(await cancelAppointment(as(f.clerkA), made.id)).toEqual({ ok: true });
    const [ok] = buttons(line.sent[0]!.messages[0]!);
    expect(texts(await answerFromLine(lineUser, ok!, NOW))).toEqual([words.gone]);
    expect(await recordPhoneAnswer(as(f.clerkA), made.id, { answer: "accept" }, NOW)).toEqual({ ok: false, error: "settled" });
    // A cancelled one no longer blocks booking the car again.
    expect((await book(f.clerkA, c.carId, { day: IN_TWO_DAYS })).id).not.toBe(made.id);
  });
});

describe("an Appointment is not a Visit; a car with no Appointment is served as before", () => {
  it("making one opens no Visit", async () => {
    const c = await car();
    await book(f.clerkA, c.carId);
    expect(await prismaUnscoped.visit.count({ where: { carId: c.carId } })).toBe(0);
  });

  it("a car with no Appointment opens a Visit as before, with no planned work", async () => {
    const c = await car();
    expect(await appointmentOfCar(forStaff(f.actor(f.clerkA)), c.carId, f.branchA.id)).toBeNull();
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "5000", symptom: "แอร์ไม่เย็น" });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(await prismaUnscoped.workItem.count({ where: { visitId: opened.id } })).toBe(0);
  });

  it("a car with an Appointment can still be opened without its planned work, which stays to come", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId);
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "5000", symptom: "ยางรั่ว" });
    expect(opened.ok).toBe(true);
    expect((await row(made.id)).visitId).toBeNull();
  });
});

describe("Done when: the Clerk's counter shows today's Appointments for their Branch", () => {
  it("today's at the Clerk's Branch, not tomorrow's and not another Branch's; a Manager sees both Branches", async () => {
    // A slot not over yet: this afternoon, or this morning before noon.
    const half = halfDayEnds(day(TODAY), "MORNING") > NOW ? "MORNING" : "AFTERNOON";
    const here = await book(f.clerkA, (await car()).carId, { day: TODAY, half });
    const tomorrow = await book(f.clerkA, (await car()).carId, { day: TOMORROW });
    const there = await makeAppointment(
      as(f.manager),
      { carId: (await car()).carId, branchId: f.branchB.id, day: TODAY, half, work: "x" },
      fakePush().push,
      NOW,
    );
    if (!there.ok) throw new Error(there.error);
    const clerk = (await todaysAppointments(forStaff(f.actor(f.clerkA)), NOW)).map((a) => a.id);
    expect(clerk).toContain(here.id);
    expect(clerk).not.toContain(tomorrow.id);
    expect(clerk).not.toContain(there.id);
    const manager = (await todaysAppointments(forStaff(f.actor(f.manager)), NOW)).map((a) => a.id);
    expect(manager).toEqual(expect.arrayContaining([here.id, there.id]));
    expect((await todaysAppointments(forStaff(f.actor(f.clerkB)), NOW)).map((a) => a.id)).toContain(there.id);
  });
});

describe("Done when: opening a Visit for a car with an Appointment offers to do the planned work", () => {
  it("the car's Appointment is offered at its Branch, and doing it puts the planned work on the Visit", async () => {
    const c = await car();
    const made = await book(f.salesA, c.carId, { repairTypeId, problem: "โช้คหน้าซ้ายรั่ว" });
    const offered = await appointmentOfCar(forStaff(f.actor(f.clerkA)), c.carId, f.branchA.id);
    expect(offered).toMatchObject({ id: made.id, work: "เปลี่ยนโช้คอัพหน้า", problem: "โช้คหน้าซ้ายรั่ว" });
    // Not offered at another Branch.
    expect(await appointmentOfCar(forStaff(f.actor(f.clerkB)), c.carId, f.branchB.id)).toBeNull();
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "8000", symptom: "โช้คหน้าซ้ายรั่ว", appointmentId: made.id });
    if (!opened.ok) throw new Error(opened.error);
    const work = await prismaUnscoped.workItem.findMany({ where: { visitId: opened.id } });
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({ title: "เปลี่ยนโช้คอัพหน้า", repairTypeId, payer: "COOPERATIVE", addedByStaffId: f.clerkA.id });
  });

  it("an early car: the planned work can be done before its day, which counts as arrived", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId, { day: IN_TWO_DAYS });
    const opened = await openVisit(as(f.clerkA), { carId: c.carId, mileage: "1", symptom: "มาก่อนนัด", appointmentId: made.id });
    expect(opened.ok).toBe(true);
    expect(appointmentState(await row(made.id), NOW)).toBe("arrived");
  });

  it("a Clerk of another Branch cannot do it on their Visit", async () => {
    const c = await car();
    const made = await book(f.clerkA, c.carId);
    expect(await openVisit(as(f.clerkB), { carId: c.carId, mileage: "1", symptom: "x", appointmentId: made.id })).toEqual({
      ok: false,
      error: "appointmentGone",
    });
    expect(await prismaUnscoped.visit.count({ where: { carId: c.carId } })).toBe(0);
  });
});

describe("Done when: the driver's messages are in Thai and follow the wording agreed with the workshop", () => {
  const card = {
    id: "c00000000000000000000000a",
    revision: 1,
    day: day("2026-12-14"),
    half: "MORNING" as const,
    plate: "1กข1234",
    work: "เปลี่ยนถ่ายน้ำมันเครื่อง",
    inviteeName: "สมใจ ตัวอย่าง",
  };

  it("the invitation and the appointment card read as in the LINE demo shown to the workshop", () => {
    const invite = invitation(card);
    expect(invite.altText).toBe("อู่ขอนัดรถ 1กข 1234 วันจันทร์ที่ 14 ธ.ค. ช่วงเช้า สะดวกไหมคะ");
    expect(texts(invite)).toEqual(
      expect.arrayContaining([
        "นัดเข้าซ่อม · รอคำตอบ",
        "เรียนคุณสมใจ ตัวอย่าง อู่ขอนัดรถเข้าซ่อมค่ะ",
        "วันจันทร์ที่ 14 ธ.ค. ช่วงเช้า",
        "ทะเบียน",
        "1กข 1234",
        "สะดวกไหมคะ",
        "สะดวก",
        "เลือกวันอื่น",
      ]),
    );
    const kept = ticket(card, "อู่ตัวอย่าง");
    expect(kept.altText).toBe("ใบนัด: รถ 1กข 1234 วันจันทร์ที่ 14 ธ.ค. ช่วงเช้า ที่อู่ตัวอย่าง");
    expect(texts(kept)).toEqual(expect.arrayContaining(["ใบนัดเข้าซ่อม · ยืนยันแล้ว", "ขอเปลี่ยนวัน"]));
  });

  it("every fixed sentence the driver reads is the demo's own wording", () => {
    const demo = readFileSync("demo/line-live/lib/messages.js", "utf8") + readFileSync("demo/line-live/lib/core.js", "utf8");
    const fixed = [
      words.inviteHeader,
      words.askOk,
      words.ok,
      words.pick,
      words.pickText,
      words.ticketHeader,
      words.change,
      words.already,
      words.pickPrompt,
      words.badSlot,
      words.gone,
      words.notYours,
      words.morning,
      words.afternoon,
      "อู่ขอนัดรถเข้าซ่อมค่ะ",
      "ขอบคุณค่ะ ยืนยันนัดแล้ว พบกัน",
      "เลื่อนนัดเป็น",
    ];
    for (const sentence of fixed) expect(demo, sentence).toContain(sentence);
  });

  it("the half-days offered instead are the next days, never the one it is on", () => {
    const slots = slotsAfter(NOW, { day: day(TOMORROW), half: "MORNING" });
    expect(slots.length).toBeLessThanOrEqual(13);
    expect(slots.some((s) => s.dayInput === TOMORROW && s.half === "MORNING")).toBe(false);
    expect(slots.some((s) => s.dayInput === TOMORROW && s.half === "AFTERNOON")).toBe(true);
    expect(slots.every((s) => s.dayInput > TODAY)).toBe(true);
  });
});
