import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { prismaUnscoped } from "@/lib/db";
import { can } from "@/lib/permissions";
import { createPart } from "@/lib/parts";
import {
  carForRequisition,
  counterRequisitions,
  createRequisition,
  myRequisitions,
  waitingRequisitions,
  visitRequisitions,
  type Requester,
} from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork, removeWork } from "@/lib/work";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 17: the Mechanic makes a Parts Requisition. One test or more per
 * rule of the issue, through each person's own client. Everyone and every
 * part here is made up.
 */

const run = `rq-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let pads: string;
let oil: string;

const as = (who: Fixture["clerkA"]): Requester => ({ ...f.actor(who), staffId: who.id, name: who.name });

async function newCar() {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `9ทฉ${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  return car;
}

/** A car with an open Visit at the clerk's Branch and one piece of work on it. */
async function workOnCar(clerk: Fixture["clerkA"], mechanic: Fixture["clerkA"]) {
  const car = await newCar();
  const visit = await openVisit(as(clerk), {
    carId: car.id,
    mileage: "100000",
    symptom: "เบรกมีเสียง",
    chargedName: "ผู้รับผิดชอบ ทดสอบ",
  });
  if (!visit.ok) throw new Error(visit.error);
  const work = await addWork(as(mechanic), visit.id, { text: "เปลี่ยนผ้าเบรกหน้า" });
  if (!work.ok) throw new Error(work.error);
  return { car, visitId: visit.id, workItemId: work.id };
}

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const a = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  const b = await createPart(manager, f.workshopId, { name: "น้ำมันเบรก (ทดสอบ)", price: "180" });
  if (!a.ok || !b.ok) throw new Error("parts");
  pads = a.id;
  oil = b.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("a requisition for a car names the piece of work, on an open Visit", () => {
  it("sends several parts for one piece of work, picked or typed, each on its own row", async () => {
    const { visitId, workItemId } = await workOnCar(f.clerkA, f.mechanicA);
    const sent = await createRequisition(as(f.mechanicA), {
      workItemId,
      lines: [
        { partId: pads, quantity: 1 },
        { partId: oil, quantity: 2 },
        { name: "  คลิปล็อก  ผ้าเบรก ", quantity: 4 },
      ],
    });
    if (!sent.ok) throw new Error(sent.error);
    const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({
      where: { id: sent.id },
      include: { lines: { orderBy: { position: "asc" } } },
    });
    expect(row).toMatchObject({
      branchId: f.branchA.id,
      visitId,
      workItemId,
      requestedByStaffId: f.mechanicA.id,
      requestedByName: f.mechanicA.name,
      status: "WAITING",
    });
    expect(row.lines.map((line) => [line.partId, line.name, line.quantity])).toEqual([
      [pads, "ผ้าเบรกหน้า (ทดสอบ)", 1],
      [oil, "น้ำมันเบรก (ทดสอบ)", 2],
      [null, "คลิปล็อก ผ้าเบรก", 4],
    ]);
  });

  it("refuses once the Visit is closed", async () => {
    const { visitId, workItemId } = await workOnCar(f.clerkA, f.mechanicA);
    await prismaUnscoped.visit.update({ where: { id: visitId }, data: f.closedNow() });
    expect(await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: pads, quantity: 1 }] })).toEqual({
      ok: false,
      error: "visitClosed",
    });
  });

  it("reaches no piece of work at another Branch", async () => {
    const { workItemId } = await workOnCar(f.clerkB, f.mechanicB);
    expect(await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: pads, quantity: 1 }] })).toEqual({
      ok: false,
      error: "notFound",
    });
  });

  it("keeps the piece of work: it cannot be removed once parts were asked for it", async () => {
    const { workItemId } = await workOnCar(f.clerkA, f.mechanicA);
    const sent = await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: pads, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    expect(await removeWork(as(f.mechanicA), workItemId)).toEqual({ ok: false, error: "hasRequisition" });
  });
});

describe("a car with no open Visit is refused, with a message that says why", () => {
  it("tells apart a car not checked in, one open at another Branch, and an unknown plate", async () => {
    const db = forStaff(f.actor(f.mechanicA));
    const idle = await newCar();
    expect(await carForRequisition(db, f.workshopId, idle.plate)).toEqual({ state: "notCheckedIn", plate: idle.plate });
    const { car: atB } = await workOnCar(f.clerkB, f.mechanicB);
    expect(await carForRequisition(db, f.workshopId, atB.plate)).toEqual({
      state: "otherBranch",
      plate: atB.plate,
      branchName: "สาขา B",
    });
    const { car: here, visitId } = await workOnCar(f.clerkA, f.mechanicA);
    expect(await carForRequisition(db, f.workshopId, ` ${here.plate} `)).toEqual({
      state: "open",
      plate: here.plate,
      visitId,
    });
    expect(await carForRequisition(db, f.workshopId, "9ฮฮ9999")).toEqual({ state: "unknown", plate: "9ฮฮ9999" });
  });
});

describe("a requisition for the workshop has no car", () => {
  it("is sent with neither Visit nor work, at the Mechanic's Branch", async () => {
    const sent = await createRequisition(as(f.mechanicB), { lines: [{ name: "ถุงมือ", quantity: 2 }] });
    if (!sent.ok) throw new Error(sent.error);
    expect(await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } })).toMatchObject({
      branchId: f.branchB.id,
      visitId: null,
      workItemId: null,
    });
  });
});

describe("what a requisition holds", () => {
  it("refuses no parts, a bad quantity, a blank or overlong name, and an unknown part", async () => {
    const me = as(f.mechanicA);
    expect(await createRequisition(me, { lines: [] })).toEqual({ ok: false, error: "noLines" });
    for (const quantity of [0, -1, 1.5, 1000, Number.NaN]) {
      expect(await createRequisition(me, { lines: [{ partId: pads, quantity }] }), String(quantity)).toEqual({
        ok: false,
        error: "invalidQuantity",
      });
    }
    expect(await createRequisition(me, { lines: [{ name: "  ", quantity: 1 }] })).toEqual({
      ok: false,
      error: "partNameRequired",
    });
    expect(await createRequisition(me, { lines: [{ name: "ก".repeat(121), quantity: 1 }] })).toEqual({
      ok: false,
      error: "nameTooLong",
    });
    expect(await createRequisition(me, { lines: [{ partId: "no-such-part", quantity: 1 }] })).toEqual({
      ok: false,
      error: "notFound",
    });
    const many = Array.from({ length: 31 }, () => ({ partId: pads, quantity: 1 }));
    expect(await createRequisition(me, { lines: many })).toEqual({ ok: false, error: "tooManyLines" });
  });

  it("is made by a Mechanic only", async () => {
    for (const who of [f.storekeeperA, f.clerkA, f.salesA, f.manager]) {
      await expect(createRequisition(as(who), { lines: [{ partId: pads, quantity: 1 }] }), who.role).rejects.toThrow(
        AccessError,
      );
    }
  });
});

describe("the Storekeeper sees it arrive; the Mechanic sees where their own stand", () => {
  it("the parts room of that Branch lists it, oldest first, with its car, work and parts, and no price", async () => {
    const { car, workItemId } = await workOnCar(f.clerkA, f.mechanicA);
    const sent = await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: pads, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    const queue = await waitingRequisitions(forStaff(f.actor(f.storekeeperA)));
    const mine = queue.find((requisition) => requisition.id === sent.id);
    expect(mine).toMatchObject({
      plate: car.plate,
      workTitle: "เปลี่ยนผ้าเบรกหน้า",
      requestedByName: f.mechanicA.name,
      status: "WAITING",
      lines: [{ partId: pads, name: "ผ้าเบรกหน้า (ทดสอบ)", quantity: 1 }],
    });
    expect(JSON.stringify(queue)).not.toMatch(/Satang|90000/);
    const times = queue.map((requisition) => requisition.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    // Branch B's parts room does not see it.
    const other = await waitingRequisitions(forStaff(f.actor({ ...f.mechanicB, role: "STOREKEEPER" })));
    expect(other.map((requisition) => requisition.id)).not.toContain(sent.id);
  });

  it("a Mechanic's own list shows only theirs, newest first, with where each stands", async () => {
    const sent = await createRequisition(as(f.mechanicA), { lines: [{ name: "ผ้าเช็ดมือ", quantity: 3 }] });
    if (!sent.ok) throw new Error(sent.error);
    await prismaUnscoped.partsRequisition.update({
      where: { id: sent.id },
      data: {
        status: "HANDED_OVER",
        handedOverByStaffId: f.storekeeperA.id,
        handedOverByName: f.storekeeperA.name,
        handedOverAt: new Date(),
      },
    });
    const mine = await myRequisitions(forStaff(f.actor(f.mechanicA)), f.mechanicA.id);
    expect(mine[0]).toMatchObject({ id: sent.id, status: "HANDED_OVER", plate: null, workTitle: null });
    expect(mine.every((requisition) => requisition.requestedByName === f.mechanicA.name)).toBe(true);
  });
});

describe("the counter sees requisitions too (issue 23)", () => {
  it("a Visit lists all of its own, oldest first", async () => {
    const { visitId, workItemId } = await workOnCar(f.clerkA, f.mechanicA);
    const first = await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: pads, quantity: 1 }] });
    const second = await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: oil, quantity: 2 }] });
    if (!first.ok || !second.ok) throw new Error("sent");
    const listed = await visitRequisitions(forStaff(f.actor(f.clerkA)), visitId);
    expect(listed.map((r) => [r.id, r.workTitle, r.status])).toEqual([
      [first.id, "เปลี่ยนผ้าเบรกหน้า", "WAITING"],
      [second.id, "เปลี่ยนผ้าเบรกหน้า", "WAITING"],
    ]);
  });

  it("a Clerk's list has their Branch's still in the parts room; a Manager's every Branch's; none with a price", async () => {
    const { workItemId } = await workOnCar(f.clerkB, f.mechanicB);
    const atB = await createRequisition(as(f.mechanicB), { workItemId, lines: [{ partId: pads, quantity: 1 }] });
    const atA = await createRequisition(as(f.mechanicA), { lines: [{ name: "ถุงมือ", quantity: 1 }] });
    if (!atB.ok || !atA.ok) throw new Error("sent");
    const clerk = await counterRequisitions(forStaff(f.actor(f.clerkA)));
    expect(clerk.open.map((r) => r.id)).toContain(atA.id);
    expect(clerk.open.map((r) => r.id)).not.toContain(atB.id);
    expect(clerk.open.every((r) => r.status !== "SIGNED")).toBe(true);
    const manager = await counterRequisitions(forStaff(f.actor(f.manager)));
    expect(manager.open.map((r) => r.id)).toEqual(expect.arrayContaining([atA.id, atB.id]));
    expect(JSON.stringify(clerk)).not.toMatch(/Satang/);
  });

  it("only the counter has the list", () => {
    for (const role of ["MECHANIC", "STOREKEEPER", "SALES"] as const) expect(can(role, "requisition.list")).toBe(false);
    for (const role of ["MANAGER", "CLERK"] as const) expect(can(role, "requisition.list")).toBe(true);
  });
});
