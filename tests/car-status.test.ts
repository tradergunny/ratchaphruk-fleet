import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { carStatus, daysIn, openVisitsWithStatus, statusBoard } from "@/lib/car-status";
import { createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, type Closer } from "@/lib/closing";
import { prismaUnscoped } from "@/lib/db";
import { handOver } from "@/lib/handover";
import { createPart } from "@/lib/parts";
import { createRequisition } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, type Fixture } from "./fixture";

/**
 * A car's status (lib/car-status.ts): read from what staff already record,
 * never typed in. Everyone, every car and every part is made up.
 */

const run = `cs-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let pads: string;
let brakeJob: string;
/** Noon in Bangkok on the day the tests call "today". */
const NOW = new Date("2025-06-10T05:00:00.000Z");

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A car in the workshop since `openedAt`. */
async function openCar(clerk: Fixture["clerkA"], openedAt = "2025-06-10T02:00:00.000Z") {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: `7คส${1000 + ++plates}`, cooperativeId: coopId });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), { carId: car.id, mileage: "50000", symptom: "เบรกมีเสียง", chargedName: "ผู้ถือสัญญา ทดสอบ" });
  if (!visit.ok) throw new Error(visit.error);
  await prismaUnscoped.visit.update({ where: { id: visit.id }, data: { openedAt: new Date(openedAt) } });
  return visit.id;
}

async function work(clerk: Fixture["clerkA"], visitId: string) {
  const added = await addWork(as(clerk), visitId, { repairTypeId: brakeJob });
  if (!added.ok) throw new Error(added.error);
  return added.id;
}

const statusOf = async (who: Fixture["clerkA"], visitId: string) =>
  (await openVisitsWithStatus(forStaff(f.actor(who)), NOW)).find((visit) => visit.id === visitId);

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const part = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  if (!part.ok) throw new Error("part");
  pads = part.id;
  const group = await manager.repairGroup.create({ data: { workshopId: f.workshopId, name: "ทดสอบ" } });
  const type = await manager.repairType.create({
    data: { workshopId: f.workshopId, groupId: group.id, name: "เปลี่ยนผ้าเบรกหน้า", payer: "CONTRACT_HOLDER", suggestedPriceSatang: 120_000 },
  });
  brakeJob = type.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("a car's status, worked out", () => {
  const open = { closedAt: null, workCount: 0, partsWaiting: 0 };

  it("is waiting until work is recorded, then repairing", () => {
    expect(carStatus(open)).toBe("WAITING");
    expect(carStatus({ ...open, workCount: 2 })).toBe("REPAIRING");
  });

  it("is waiting for parts while the parts room has not handed a requisition over", () => {
    expect(carStatus({ ...open, workCount: 1, partsWaiting: 1 })).toBe("WAITING_PARTS");
  });

  it("is finished once the Visit is closed, or 'no repair' when it closed with a reason", () => {
    const closedAt = new Date();
    expect(carStatus({ closedAt, workCount: 1, partsWaiting: 0 })).toBe("DONE");
    expect(carStatus({ closedAt, noRepairReason: "ลูกค้าไม่ซ่อม", workCount: 0, partsWaiting: 0 })).toBe("NO_REPAIR");
  });

  it("counts days in by the Bangkok calendar, not by 24 hours", () => {
    // In at 23:30 Bangkok, read at 00:30 Bangkok: the next day.
    expect(daysIn(new Date("2025-06-09T16:30:00.000Z"), new Date("2025-06-09T17:30:00.000Z"))).toBe(1);
    // In at 00:30 Bangkok, read at 23:30 the same day.
    expect(daysIn(new Date("2025-06-09T17:30:00.000Z"), new Date("2025-06-10T16:30:00.000Z"))).toBe(0);
    expect(daysIn(new Date("2025-06-07T05:00:00.000Z"), NOW)).toBe(3);
  });
});

describe("the cars in the workshop, with their status", () => {
  it("follow the record: waiting, repairing, waiting for parts, then repairing again once handed over", async () => {
    const visitId = await openCar(f.clerkA, "2025-06-08T03:00:00.000Z");
    expect(await statusOf(f.clerkA, visitId)).toMatchObject({ status: "WAITING", days: 2, workCount: 0 });

    const job = await work(f.clerkA, visitId);
    expect(await statusOf(f.clerkA, visitId)).toMatchObject({ status: "REPAIRING", workCount: 1 });

    const sent = await createRequisition(as(f.mechanicA), { workItemId: job, lines: [{ partId: pads, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    expect(await statusOf(f.clerkA, visitId)).toMatchObject({ status: "WAITING_PARTS", partsWaiting: 1 });

    const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id } });
    const handed = await handOver(as(f.storekeeperA), sent.id, rows.map((row) => ({ lineId: row.id, quantity: row.quantity })));
    if (!handed.ok) throw new Error(handed.error);
    expect(await statusOf(f.clerkA, visitId)).toMatchObject({ status: "REPAIRING", partsWaiting: 0 });
  });

  it("are a Clerk's own Branch's only", async () => {
    const visitId = await openCar(f.clerkB);
    expect(await statusOf(f.clerkB, visitId)).toMatchObject({ status: "WAITING", days: 0 });
    expect(await statusOf(f.clerkA, visitId)).toBeUndefined();
    expect(await statusOf(f.manager, visitId)).toBeDefined();
  });
});

describe("the status board", () => {
  it("is the Manager's alone", async () => {
    for (const who of [f.clerkA, f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(statusBoard(f.actor(who), NOW)).rejects.toThrow(AccessError);
    }
  });

  it("lists every Branch's cars in the workshop, and the cars that left today, newest first", async () => {
    const before = await statusBoard(f.actor(f.manager), NOW);
    // Two cars from the tests above: one at each Branch.
    expect(before.inWorkshop.map((visit) => visit.branchName).sort()).toEqual(["สาขา A", "สาขา B"]);
    expect(before.leftToday).toEqual([]);

    const done = await openCar(f.clerkA);
    await work(f.clerkA, done);
    expect(await closeVisit(as(f.clerkA), done)).toMatchObject({ ok: true });
    await prismaUnscoped.visit.update({ where: { id: done }, data: { closedAt: new Date("2025-06-10T03:00:00.000Z") } });

    const left = await openCar(f.clerkB);
    expect(await closeWithoutRepair(as(f.clerkB), left, "ลูกค้าไม่ซ่อม")).toEqual({ ok: true });
    await prismaUnscoped.visit.update({ where: { id: left }, data: { closedAt: new Date("2025-06-10T04:00:00.000Z") } });

    // Closed yesterday, by the Bangkok calendar: not on today's board.
    const yesterday = await openCar(f.clerkA);
    await work(f.clerkA, yesterday);
    expect(await closeVisit(as(f.clerkA), yesterday)).toMatchObject({ ok: true });
    await prismaUnscoped.visit.update({ where: { id: yesterday }, data: { closedAt: new Date("2025-06-09T16:30:00.000Z") } });

    const board = await statusBoard(f.actor(f.manager), NOW);
    expect(board.leftToday.map((visit) => [visit.id, visit.status, visit.branchName])).toEqual([
      [left, "NO_REPAIR", "สาขา B"],
      [done, "DONE", "สาขา A"],
    ]);
    expect(board.counts).toEqual({ inWorkshop: 2, waitingParts: 0, doneToday: 1 });
  });
});
