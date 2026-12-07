import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import {
  askFromLine,
  closeRequest,
  confirmRequest,
  countPendingRequests,
  DRAFT_LIFETIME_MS,
  offerOtherDay,
  pendingRequests,
  problemFromLine,
} from "@/lib/appointment-requests";
import { appointmentOfCar, makeAppointment, openAppointments, type Booker } from "@/lib/appointments";
import { addRegularDriver, changeContractHolder, createCar, createCooperative, getCar } from "@/lib/cars";
import { addDaysInput, parseDateInput, todayInput, toDateInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { isCheckViolation, isUniqueViolation } from "@/lib/db-errors";
import { createLineLink, redeemLineLink } from "@/lib/line-link";
import { type LineMessage, type LinePush } from "@/lib/line-messages";
import { handleLineWebhook } from "@/lib/line-webhook";
import th from "@/messages/th.json";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 30: a driver asks for a repair day on LINE and staff confirm it
 * (decisions 33 and 40). One test or more per rule and per "Done when" line.
 * Every person, car and LINE user here is made up, and nothing is sent to
 * LINE: a fake push records what would have gone.
 */

const run = `rq-${Date.now()}`;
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
const IN_THREE_DAYS = addDaysInput(TODAY, 3);
const day = (input: string) => parseDateInput(input)!;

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
  const made = await createCar(db, f.workshopId, { plate: `7ฮร${1000 + ++plates}`, cooperativeId: coopId });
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
    regularName: people.regularDrivers[0]!.driver.name,
  };
}

async function linkLine(carId: string, driverId: string, lineUserId = newLineUser()) {
  const made = await createLineLink(as(f.clerkA), carId, driverId);
  if (!made.ok) throw new Error(made.error);
  const used = await redeemLineLink(made.token, lineUserId);
  if (!used.ok) throw new Error(used.reason);
  return lineUserId;
}

/** One LINE webhook call, signed as LINE signs it; returns the replies. */
async function webhook(events: unknown[]) {
  const raw = JSON.stringify({ destination: "Uworkshop", events });
  const signature = createHmac("sha256", SECRET).update(raw).digest("base64");
  const sent: LineMessage[][] = [];
  const status = await handleLineWebhook(raw, signature, {
    secret: SECRET,
    reply: async (_token, messages) => {
      sent.push(messages);
    },
  });
  expect(status).toBe(200);
  return sent;
}

const tap = (userId: string, data: string) => ({
  type: "postback",
  replyToken: "r-tap",
  source: { type: "user", userId },
  postback: { data },
});
const say = (userId: string, text: string) => ({
  type: "message",
  replyToken: "r-say",
  source: { type: "user", userId },
  message: { type: "text", text },
});

/** The quick-reply buttons under a message: label and postback data. */
function quickReplies(message: LineMessage | undefined) {
  const items = ((message?.quickReply as { items?: { action: { label: string; data: string } }[] }) ?? {}).items ?? [];
  return items.map((item) => item.action);
}

/** Every text in a message, flex or plain. */
function texts(message: unknown): string[] {
  if (Array.isArray(message)) return message.flatMap(texts);
  if (message && typeof message === "object") {
    const object = message as Record<string, unknown>;
    return [
      ...(typeof object.text === "string" ? [object.text] : []),
      ...(typeof object.label === "string" ? [object.label] : []),
      ...Object.entries(object)
        .filter(([key]) => key !== "text" && key !== "label")
        .flatMap(([, value]) => texts(value)),
    ];
  }
  return [];
}

const ask = (c: string, b: string, d = TOMORROW, h: "am" | "pm" = "am") => `a=ask&c=${c}&b=${b}&d=${d}&h=${h}`;

/** The whole request in LINE: pick the car, Branch and day, then type the problem. */
async function request(
  lineUserId: string,
  carId: string,
  { branchId = f.branchA.id, d = TOMORROW, h = "am" as "am" | "pm", problem = "เบรกมีเสียงดังตอนจอด" } = {},
) {
  await webhook([tap(lineUserId, ask(carId, branchId, d, h))]);
  await webhook([say(lineUserId, problem)]);
  return prismaUnscoped.appointmentRequest.findFirstOrThrow({
    where: { workshopId: f.workshopId, carId, status: "PENDING" },
  });
}

const requestRow = (id: string) => prismaUnscoped.appointmentRequest.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, `${run} สหกรณ์`);
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const group = await prismaUnscoped.repairGroup.create({ data: { workshopId: f.workshopId, name: "เบรก" } });
  const type = await prismaUnscoped.repairType.create({
    data: { workshopId: f.workshopId, groupId: group.id, name: "เปลี่ยนผ้าเบรกหน้า", payer: "CONTRACT_HOLDER" },
  });
  repairTypeId = type.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("a linked person picks a car, the Branch, a day and its half, and types the problem", () => {
  it("each step offers the next as buttons, and the problem typed sends it", async () => {
    const one = await car();
    const two = await car();
    // The same person drives a second car regularly: one LINE, two cars.
    const added = await addRegularDriver(forStaff(f.actor(f.clerkA)), f.workshopId, two.carId, { driverId: one.holderId });
    expect(added.ok).toBe(true);
    const userId = await linkLine(one.carId, one.holderId);
    await linkLine(two.carId, one.holderId, userId);

    const [cars] = await webhook([tap(userId, "a=ask")]);
    expect(cars![0]!.text).toBe(words.askCar);
    const carButtons = quickReplies(cars![0]);
    expect(carButtons.map((b) => b.data).sort()).toEqual([`a=ask&c=${one.carId}`, `a=ask&c=${two.carId}`].sort());

    const [branches] = await webhook([tap(userId, `a=ask&c=${one.carId}`)]);
    expect(quickReplies(branches![0]).map((b) => b.label)).toEqual(["สาขา A", "สาขา B"]);

    const [days] = await webhook([tap(userId, `a=ask&c=${one.carId}&b=${f.branchB.id}`)]);
    const dayButtons = quickReplies(days![0]);
    expect(dayButtons.length).toBeLessThanOrEqual(13);
    expect(dayButtons[0]!.data).toBe(ask(one.carId, f.branchB.id, TOMORROW, "am"));
    expect(dayButtons[1]!.data).toBe(ask(one.carId, f.branchB.id, TOMORROW, "pm"));

    const [prompt] = await webhook([tap(userId, ask(one.carId, f.branchB.id, IN_TWO_DAYS, "pm"))]);
    expect(texts(prompt)[0]).toContain("พิมพ์อาการของรถ");

    const [sent] = await webhook([say(userId, "  แอร์ไม่เย็น   มีเสียงดัง ")]);
    expect(texts(sent)[0]).toContain("ส่งคำขอนัดแล้วค่ะ");
    expect(texts(sent)[0]).toContain("ยังไม่ใช่นัดจนกว่าเจ้าหน้าที่จะยืนยัน");

    const row = await prismaUnscoped.appointmentRequest.findFirstOrThrow({ where: { carId: one.carId } });
    expect(row).toMatchObject({
      branchId: f.branchB.id,
      driverId: one.holderId,
      driverName: one.holderName,
      half: "AFTERNOON",
      problem: "แอร์ไม่เย็น มีเสียงดัง",
      status: "PENDING",
    });
    expect(toDateInput(row.day)).toBe(IN_TWO_DAYS);
  });

  it("with one car the car is not asked for; typing ขอนัดซ่อม starts it as the button does", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const [reply] = await webhook([say(userId, "ขอนัดซ่อม")]);
    expect(reply![0]!.text).toContain("เข้าสาขาไหน");
    expect(quickReplies(reply![0]).map((b) => b.data)).toContain(`a=ask&c=${c.carId}&b=${f.branchA.id}`);
  });

  it("linking LINE offers the ขอนัดซ่อม button straight away", async () => {
    const c = await car();
    const made = await createLineLink(as(f.clerkA), c.carId, c.holderId);
    if (!made.ok) throw new Error(made.error);
    const [reply] = await webhook([say(newLineUser(), `#${made.token}`)]);
    expect(quickReplies(reply![0])).toEqual([expect.objectContaining({ data: "a=ask", label: words.askButton })]);
  });

  it("a half-day already over, or too far ahead, is refused", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    for (const d of [addDaysInput(TODAY, -1), addDaysInput(TODAY, 30), "2026-13-40"]) {
      const [reply] = await webhook([tap(userId, ask(c.carId, f.branchA.id, d))]);
      expect(reply![0]!.text, d).toBe(words.askAgain);
    }
    expect(await prismaUnscoped.appointmentRequest.count({ where: { carId: c.carId } })).toBe(0);
  });

  it("a problem that is too long is refused and can be typed again", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    await webhook([tap(userId, ask(c.carId, f.branchA.id))]);
    const [tooLong] = await webhook([say(userId, "ก".repeat(501))]);
    expect(tooLong![0]!.text).toContain("ยาวเกินไป");
    const [sent] = await webhook([say(userId, "ยางรั่ว")]);
    expect(texts(sent)[0]).toContain("ส่งคำขอนัดแล้วค่ะ");
  });

  it("the picked day waits a while for the problem, then other messages are ignored again", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    await askFromLine(userId, ask(c.carId, f.branchA.id), NOW);
    const late = new Date(NOW.getTime() + DRAFT_LIFETIME_MS + 1000);
    expect(await problemFromLine(userId, "เบรกดัง", late)).toEqual([]);
    expect(await problemFromLine(userId, "เบรกดัง", NOW)).not.toEqual([]);
    // Someone typing with nothing picked gets no reply, as before.
    const other = await car();
    const quiet = await linkLine(other.carId, other.holderId);
    expect(await webhook([say(quiet, "สวัสดีค่ะ")])).toEqual([]);
  });
});

describe("it is a request, not yet an Appointment", () => {
  it("no Appointment exists until staff answer, and staff never see an unsent one", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    await webhook([tap(userId, ask(c.carId, f.branchA.id))]);
    const clerk = forStaff(f.actor(f.clerkA));
    expect((await pendingRequests(clerk)).map((r) => r.car.id)).not.toContain(c.carId);
    await webhook([say(userId, "ไฟหน้าไม่ติด")]);
    expect((await pendingRequests(clerk)).map((r) => r.car.id)).toContain(c.carId);
    expect(await appointmentOfCar(clerk, c.carId)).toBeNull();
    expect(await prismaUnscoped.appointment.count({ where: { carId: c.carId } })).toBe(0);
  });

  it("a car with an Appointment to come, or a request waiting, cannot be asked for again", async () => {
    const booked = await car();
    const userId = await linkLine(booked.carId, booked.holderId);
    const made = await makeAppointment(
      as(f.clerkA),
      { carId: booked.carId, day: TOMORROW, half: "MORNING", work: "เช็กระยะ" },
      fakePush().push,
      NOW,
    );
    expect(made.ok).toBe(true);
    const [reply] = await webhook([tap(userId, "a=ask")]);
    expect(reply![0]!.text).toContain("มีนัดอยู่แล้ว");

    const waiting = await car();
    const holder = await linkLine(waiting.carId, waiting.holderId);
    const regular = await linkLine(waiting.carId, waiting.regularId);
    await request(holder, waiting.carId);
    const [again] = await webhook([tap(regular, "a=ask")]);
    expect(again![0]!.text).toContain("มีคำขอนัดรอเจ้าหน้าที่ตอบอยู่แล้ว");
  });
});

describe("Done when: a request appears in front of Sales and the Clerk of the right Branch", () => {
  it("only the picked Branch's Sales and Clerk, and the Manager, see it and its count", async () => {
    const atA = await car();
    const atB = await car();
    const userA = await linkLine(atA.carId, atA.holderId);
    const userB = await linkLine(atB.carId, atB.holderId);
    await request(userA, atA.carId, { branchId: f.branchA.id });
    await request(userB, atB.carId, { branchId: f.branchB.id });

    const seen = async (who: Fixture["clerkA"]) =>
      (await pendingRequests(forStaff(f.actor(who)))).map((r) => r.car.id);
    for (const who of [f.salesA, f.clerkA]) {
      expect(await seen(who)).toContain(atA.carId);
      expect(await seen(who)).not.toContain(atB.carId);
    }
    expect(await seen(f.clerkB)).toContain(atB.carId);
    expect(await seen(f.clerkB)).not.toContain(atA.carId);
    expect(await seen(f.manager)).toEqual(expect.arrayContaining([atA.carId, atB.carId]));
    const listed = (await pendingRequests(forStaff(f.actor(f.manager)))).find((r) => r.car.id === atB.carId)!;
    expect(listed).toMatchObject({ branchName: "สาขา B", driverName: atB.holderName, problem: "เบรกมีเสียงดังตอนจอด" });

    expect(await countPendingRequests(forStaff(f.actor(f.clerkA)))).toBeGreaterThanOrEqual(1);
    const theirs = await prismaUnscoped.appointmentRequest.count({
      where: { workshopId: f.workshopId, branchId: f.branchB.id, status: "PENDING" },
    });
    expect(await countPendingRequests(forStaff(f.actor(f.clerkB)))).toBe(theirs);
  });

  it("staff of another Branch cannot answer it", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId, { branchId: f.branchB.id });
    expect(await confirmRequest(as(f.salesA), r.id, { repairTypeId }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "notFound",
    });
    expect((await requestRow(r.id)).status).toBe("PENDING");
  });

  it("a Mechanic or Storekeeper cannot see or answer one", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      await expect(pendingRequests(forStaff(f.actor(who)))).rejects.toThrow(AccessError);
      await expect(confirmRequest(as(who), "x", {}, fakePush().push, NOW)).rejects.toThrow(AccessError);
    }
  });
});

describe("Done when: confirming it creates a confirmed Appointment and tells the driver", () => {
  it("Sales confirms the day asked for: a confirmed Appointment at that Branch, and the card on LINE", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.regularId);
    const r = await request(userId, c.carId, { d: IN_TWO_DAYS, h: "pm" });
    const line = fakePush();
    const done = await confirmRequest(as(f.salesA), r.id, { work: "เช็กเบรก" }, line.push, NOW);
    expect(done).toEqual({ ok: true, told: "LINE" });

    const after = await requestRow(r.id);
    expect(after).toMatchObject({ status: "CONFIRMED", answeredByName: f.salesA.name });
    const a = await prismaUnscoped.appointment.findUniqueOrThrow({ where: { id: after.appointmentId! } });
    expect(a).toMatchObject({
      branchId: f.branchA.id,
      carId: c.carId,
      half: "AFTERNOON",
      work: "เช็กเบรก",
      problem: "เบรกมีเสียงดังตอนจอด",
      status: "CONFIRMED",
      answeredVia: "LINE",
      invitedVia: "LINE",
      // The regular Driver asked, so they are the one it is for.
      inviteeDriverId: c.regularId,
      createdByName: f.salesA.name,
    });
    expect(toDateInput(a.day)).toBe(IN_TWO_DAYS);

    expect(line.sent).toHaveLength(1);
    expect(line.sent[0]!.to).toBe(userId);
    const said = texts(line.sent[0]!.messages);
    expect(said[0]).toContain("อู่ยืนยันนัดตามที่ขอแล้วค่ะ");
    expect(said).toContain("ใบนัดเข้าซ่อม · ยืนยันแล้ว");
    expect(await pendingRequests(forStaff(f.actor(f.salesA)))).not.toContainEqual(expect.objectContaining({ id: r.id }));
    // The list says who asked, not "Contract Holder", for one that came from LINE.
    const listed = (await openAppointments(forStaff(f.actor(f.salesA)), NOW)).find((row) => row.id === a.id)!;
    expect(listed).toMatchObject({ state: "confirmed", fromRequest: true, inviteeName: c.regularName });
  });

  it("the work can come from the Repair Type list, and is needed", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    expect(await confirmRequest(as(f.clerkA), r.id, {}, fakePush().push, NOW)).toEqual({ ok: false, error: "required" });
    expect(await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush().push, NOW)).toMatchObject({ ok: true });
    const a = await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: c.carId } });
    expect(a).toMatchObject({ work: "เปลี่ยนผ้าเบรกหน้า", repairTypeId });
  });

  it("when LINE does not take the card it is still confirmed, and staff are told to phone", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    expect(await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush(false).push, NOW)).toEqual({
      ok: true,
      told: "PHONE",
    });
    expect(await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: c.carId } })).toMatchObject({
      status: "CONFIRMED",
      invitedVia: "PHONE",
    });
  });

  it("two staff answering at once: one answer counts, the other changes nothing", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    expect(await confirmRequest(as(f.salesA), r.id, { repairTypeId }, fakePush().push, NOW)).toMatchObject({ ok: true });
    expect(await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "requestAnswered",
    });
    expect(await offerOtherDay(as(f.clerkA), r.id, { repairTypeId, day: IN_THREE_DAYS, half: "MORNING" }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "requestAnswered",
    });
    expect(await prismaUnscoped.appointment.count({ where: { carId: c.carId } })).toBe(1);
  });

  it("a day already over cannot be confirmed: staff offer another day", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId, { d: TOMORROW, h: "am" });
    const later = new Date(day(TOMORROW).getTime() + 6 * 60 * 60 * 1000);
    expect(await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush().push, later)).toEqual({
      ok: false,
      error: "dayPast",
    });
  });
});

describe("Done when: offering another day lets the driver accept or pick again", () => {
  it("the offer is an invitation to the person who asked; สะดวก confirms it", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.regularId);
    const r = await request(userId, c.carId, { d: TOMORROW, h: "am" });
    const line = fakePush();
    const done = await offerOtherDay(
      as(f.clerkA),
      r.id,
      { repairTypeId, day: IN_THREE_DAYS, half: "AFTERNOON" },
      line.push,
      NOW,
    );
    expect(done).toEqual({ ok: true, told: "LINE" });
    const after = await requestRow(r.id);
    expect(after.status).toBe("OFFERED");
    const a = await prismaUnscoped.appointment.findUniqueOrThrow({ where: { id: after.appointmentId! } });
    expect(a).toMatchObject({ status: "WAITING", half: "AFTERNOON", inviteeDriverId: c.regularId, invitedVia: "LINE" });
    expect(toDateInput(a.day)).toBe(IN_THREE_DAYS);

    const said = texts(line.sent[0]!.messages);
    expect(said[0]).toContain("อู่รับรถ");
    expect(said[0]).toContain("ขอเสนอวันใหม่");
    expect(said).toEqual(expect.arrayContaining([words.ok, words.pick]));

    const [reply] = await webhook([tap(userId, `a=ok&id=${a.id}&r=${a.revision}`)]);
    expect(texts(reply)[0]).toContain("ยืนยันนัดแล้ว");
    expect((await prismaUnscoped.appointment.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("CONFIRMED");
  });

  it("or the driver picks again, which moves it there, confirmed", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    await offerOtherDay(as(f.salesA), r.id, { work: "เช็กแอร์", day: IN_THREE_DAYS, half: "MORNING" }, fakePush().push, NOW);
    const a = await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: c.carId } });
    const [pick] = await webhook([tap(userId, `a=pick&id=${a.id}&r=${a.revision}`)]);
    const choice = quickReplies(pick![0]).find((b) => b.data.includes(`d=${IN_TWO_DAYS}&h=pm`))!;
    await webhook([tap(userId, choice.data)]);
    const moved = await prismaUnscoped.appointment.findUniqueOrThrow({ where: { id: a.id } });
    expect(moved).toMatchObject({ status: "CONFIRMED", half: "AFTERNOON" });
    expect(toDateInput(moved.day)).toBe(IN_TWO_DAYS);
  });

  it("offering the very day asked for is refused: that is confirming it", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId, { d: TOMORROW, h: "am" });
    expect(
      await offerOtherDay(as(f.clerkA), r.id, { repairTypeId, day: TOMORROW, half: "MORNING" }, fakePush().push, NOW),
    ).toEqual({ ok: false, error: "sameDay" });
  });

  it("a car booked meanwhile cannot get a second Appointment; staff close the request and the driver is told", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    await makeAppointment(as(f.clerkA), { carId: c.carId, day: IN_TWO_DAYS, half: "MORNING", work: "เช็กระยะ" }, fakePush().push, NOW);
    expect(await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush().push, NOW)).toEqual({
      ok: false,
      error: "alreadyBooked",
    });
    expect((await requestRow(r.id)).status).toBe("PENDING");

    const line = fakePush();
    expect(await closeRequest(as(f.clerkA), r.id, line.push, NOW)).toEqual({ ok: true, told: "LINE" });
    expect(await requestRow(r.id)).toMatchObject({ status: "CLOSED", appointmentId: null, answeredByName: f.clerkA.name });
    expect(texts(line.sent[0]!.messages)[0]).toContain("กรุณาโทรหาอู่");
    expect(await closeRequest(as(f.clerkA), r.id, line.push, NOW)).toEqual({ ok: false, error: "requestAnswered" });
  });
});

describe("Done when: a person who is not linked to a car cannot ask for it", () => {
  it("a LINE user linked to no car is told to ask the counter for a link", async () => {
    const [reply] = await webhook([tap(newLineUser(), "a=ask")]);
    expect(reply![0]!.text).toBe(words.askNotLinked);
  });

  it("a button naming someone else's car is refused, and makes no request", async () => {
    const mine = await car();
    const theirs = await car();
    const userId = await linkLine(mine.carId, mine.holderId);
    const [reply] = await webhook([tap(userId, ask(theirs.carId, f.branchA.id))]);
    expect(reply![0]!.text).toBe(words.askCarNotYours);
    expect(await prismaUnscoped.appointmentRequest.count({ where: { carId: theirs.carId } })).toBe(0);
  });

  it("the old Contract Holder can no longer ask, even half way through", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    await webhook([tap(userId, ask(c.carId, f.branchA.id))]);
    const changed = await changeContractHolder(
      forStaff(f.actor(f.clerkA)),
      f.workshopId,
      c.carId,
      { name: "ผู้ถือ ใหม่" },
      new Date("2026-06-01"),
    );
    expect(changed.ok).toBe(true);
    expect(await webhook([say(userId, "เบรกดัง")])).toEqual([]);
    const [again] = await webhook([tap(userId, "a=ask")]);
    expect(again![0]!.text).toBe(words.askNotLinked);
    expect(await prismaUnscoped.appointmentRequest.count({ where: { carId: c.carId, status: "PENDING" } })).toBe(0);
  });

  it("a Branch that is not the Workshop's, or is closed, cannot be picked", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const [reply] = await webhook([tap(userId, ask(c.carId, "cnotabranchofthisworkshop1"))]);
    expect(reply![0]!.text).toBe(words.askAgain);
  });
});

describe("a person linked in two Workshops", () => {
  it("the problem typed goes with the day they picked last, and the older pick is dropped", async () => {
    const g = await createFixture(`${run}-g`);
    try {
      const coop = await createCooperative(forStaff(g.actor(g.manager)), g.workshopId, `${run}-g สหกรณ์`);
      if (!coop.ok) throw new Error(coop.error);
      const db = forStaff(g.actor(g.clerkA));
      const made = await createCar(db, g.workshopId, { plate: `6ฮร${1000 + ++plates}`, cooperativeId: coop.id });
      if (!made.ok) throw new Error(made.error);
      const holder = await changeContractHolder(db, g.workshopId, made.id, { name: "ผู้ถือ อีกอู่" }, new Date("2026-01-01"));
      if (!holder.ok) throw new Error(holder.error);
      const holderId = (await getCar(db, made.id))!.contract!.driver.id;
      const link = await createLineLink({ ...g.actor(g.clerkA), staffId: g.clerkA.id, name: g.clerkA.name }, made.id, holderId);
      if (!link.ok) throw new Error(link.error);

      const here = await car();
      const userId = await linkLine(here.carId, here.holderId);
      const used = await redeemLineLink(link.token, userId);
      expect(used.ok).toBe(true);

      await askFromLine(userId, ask(here.carId, f.branchA.id), NOW);
      await askFromLine(userId, ask(made.id, g.branchB.id), new Date(NOW.getTime() + 1000));
      const sent = await problemFromLine(userId, "คลัตช์ลื่น", new Date(NOW.getTime() + 2000));
      expect(texts(sent)[0]).toContain("ส่งคำขอนัดแล้วค่ะ");
      expect(await prismaUnscoped.appointmentRequest.findFirstOrThrow({ where: { carId: made.id } })).toMatchObject({
        status: "PENDING",
        branchId: g.branchB.id,
        problem: "คลัตช์ลื่น",
      });
      expect(await prismaUnscoped.appointmentRequest.count({ where: { carId: here.carId } })).toBe(0);
    } finally {
      await g.cleanup();
    }
  });
});

describe("long lists of choices come in pages", () => {
  it("a Workshop with more Branches than LINE shows at once: every Branch can be reached with ถัดไป", async () => {
    const g = await createFixture(`${run}-p`);
    try {
      for (let i = 1; i <= 13; i++) {
        await prismaUnscoped.branch.create({ data: { workshopId: g.workshopId, name: `สาขา ${String(i).padStart(2, "0")}` } });
      }
      const coop = await createCooperative(forStaff(g.actor(g.manager)), g.workshopId, `${run}-p สหกรณ์`);
      if (!coop.ok) throw new Error(coop.error);
      const db = forStaff(g.actor(g.clerkA));
      const made = await createCar(db, g.workshopId, { plate: `5ฮร${1000 + ++plates}`, cooperativeId: coop.id });
      if (!made.ok) throw new Error(made.error);
      const holder = await changeContractHolder(db, g.workshopId, made.id, { name: "ผู้ถือ หลายสาขา" }, new Date("2026-01-01"));
      if (!holder.ok) throw new Error(holder.error);
      const holderId = (await getCar(db, made.id))!.contract!.driver.id;
      const link = await createLineLink({ ...g.actor(g.clerkA), staffId: g.clerkA.id, name: g.clerkA.name }, made.id, holderId);
      if (!link.ok) throw new Error(link.error);
      const userId = newLineUser();
      expect((await redeemLineLink(link.token, userId)).ok).toBe(true);

      const reached = new Set<string>();
      let data = `a=ask&c=${made.id}`;
      for (let page = 0; page < 2; page++) {
        const buttons = quickReplies((await askFromLine(userId, data, NOW))[0]);
        expect(buttons.length).toBeLessThanOrEqual(13);
        const next = buttons.find((b) => b.label === words.askMore)!;
        expect(next).toBeDefined();
        for (const b of buttons) if (b !== next) reached.add(new URLSearchParams(b.data).get("b")!);
        data = next.data;
      }
      expect(reached.size).toBe(15);
      // The last page leads back to the first.
      expect(data).toBe(`a=ask&c=${made.id}&p=0`);
    } finally {
      await prismaUnscoped.appointmentRequest.deleteMany({ where: { workshopId: g.workshopId } });
      await g.cleanup();
    }
  });
});

describe("the database holds the one-time rules overlapping requests could break", () => {
  it("the same message delivered twice sends one request", async () => {
    const c = await car();
    const userId = await linkLine(c.carId, c.holderId);
    await webhook([tap(userId, ask(c.carId, f.branchA.id)), tap(userId, ask(c.carId, f.branchA.id))]);
    await webhook([say(userId, "ยางแบน"), say(userId, "ยางแบน")]);
    expect(await prismaUnscoped.appointmentRequest.count({ where: { carId: c.carId } })).toBe(1);
  });

  it("one unsent request per person, one waiting request per car", async () => {
    const c = await car();
    const base = {
      workshopId: f.workshopId,
      branchId: f.branchA.id,
      carId: c.carId,
      driverId: c.holderId,
      driverName: c.holderName,
      day: day(TOMORROW),
      half: "MORNING" as const,
    };
    await prismaUnscoped.appointmentRequest.create({ data: base });
    await expect(prismaUnscoped.appointmentRequest.create({ data: base })).rejects.toSatisfy(isUniqueViolation);
    const sent = { ...base, status: "PENDING" as const, problem: "x", sentAt: new Date() };
    await prismaUnscoped.appointmentRequest.create({ data: sent });
    await expect(
      prismaUnscoped.appointmentRequest.create({ data: { ...sent, driverId: c.regularId } }),
    ).rejects.toSatisfy(isUniqueViolation);
  });

  it("an answered request never changes, and is answered only with its own car's Appointment at its Branch", async () => {
    const c = await car();
    const other = await car();
    const userId = await linkLine(c.carId, c.holderId);
    const r = await request(userId, c.carId);
    await confirmRequest(as(f.clerkA), r.id, { repairTypeId }, fakePush().push, NOW);
    await expect(
      prismaUnscoped.appointmentRequest.update({ where: { id: r.id }, data: { status: "PENDING" } }),
    ).rejects.toSatisfy(isCheckViolation);

    const otherUser = await linkLine(other.carId, other.holderId);
    const r2 = await request(otherUser, other.carId);
    const wrong = await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: c.carId } });
    await expect(
      prismaUnscoped.appointmentRequest.update({
        where: { id: r2.id },
        data: { status: "CONFIRMED", appointmentId: wrong.id, answeredAt: new Date(), answeredByName: "x" },
      }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.appointmentRequest.update({ where: { id: r2.id }, data: { status: "CONFIRMED" } }),
    ).rejects.toSatisfy(isCheckViolation);
  });
});
