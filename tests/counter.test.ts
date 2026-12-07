import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, type Closer } from "@/lib/closing";
import { counterSummary, LATEST_BILLS } from "@/lib/counter";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { createPart } from "@/lib/parts";
import { createRequisition } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * The counter's right-hand cards (DESIGN.md, the counter). One test or more
 * per rule. Everyone, every car, every part and every price is made up.
 */

const run = `ct-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let pads: string;
/** The Contract Holder pays, suggested at ฿1,200. */
let brakeJob: string;
/** The Cooperative pays, suggested at ฿800. */
let oilChange: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";
/** Noon in Bangkok on the day the tests call "today". */
const NOW = new Date("2025-06-10T05:00:00.000Z");

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });

async function openCar(clerk: Fixture["clerkA"]) {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: `6คต${1000 + ++plates}`, cooperativeId: coopId });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), { carId: car.id, mileage: "50000", symptom: "เบรกมีเสียง", chargedName: "ผู้ถือสัญญา ทดสอบ" });
  if (!visit.ok) throw new Error(visit.error);
  return { visitId: visit.id, plate: car.plate };
}

async function work(clerk: Fixture["clerkA"], visitId: string, repairTypeId: string) {
  const added = await addWork(as(clerk), visitId, { repairTypeId });
  if (!added.ok) throw new Error(added.error);
  return added.id;
}

/** A Visit with these jobs, closed at `closedAt`. */
async function closedAt(clerk: Fixture["clerkA"], jobs: string[], at: string) {
  const opened = await openCar(clerk);
  for (const job of jobs) await work(clerk, opened.visitId, job);
  const result = await closeVisit(as(clerk), opened.visitId);
  if (!result.ok) throw new Error(result.error);
  await prismaUnscoped.visit.update({ where: { id: opened.visitId }, data: { closedAt: new Date(at) } });
  return opened;
}

const summary = (who: Fixture["clerkA"]) => counterSummary(f.actor(who), NOW);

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
  const type = (name: string, payer: "CONTRACT_HOLDER" | "COOPERATIVE", suggestedPriceSatang: number) =>
    manager.repairType.create({ data: { workshopId: f.workshopId, groupId: group.id, name, payer, suggestedPriceSatang } });
  brakeJob = (await type("เปลี่ยนผ้าเบรกหน้า", "CONTRACT_HOLDER", 120_000)).id;
  oilChange = (await type("ถ่ายน้ำมันเครื่อง", "COOPERATIVE", 80_000)).id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("the counter's cards", () => {
  it("are the counter's alone: a Mechanic, a Storekeeper and Sales are refused", async () => {
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(counterSummary(f.actor(who), NOW)).rejects.toThrow(AccessError);
    }
  });

  it("start empty", async () => {
    expect(await summary(f.manager)).toEqual({ requests: 0, requisitions: 0, closedToday: 0, inWorkshop: 0, latestBills: [] });
  });

  it("count the Visits closed today, a Bangkok day, beside the cars still in the workshop", async () => {
    await closedAt(f.clerkA, [brakeJob], "2025-06-09T16:30:00.000Z"); // 23:30 the day before, in Bangkok
    await closedAt(f.clerkA, [brakeJob], "2025-06-09T17:30:00.000Z"); // 00:30 today, in Bangkok
    await closedAt(f.clerkB, [oilChange], "2025-06-10T03:00:00.000Z"); // 10:00 today, at Branch B
    await openCar(f.clerkA); // still in the workshop
    expect(await summary(f.manager)).toMatchObject({ closedToday: 2, inWorkshop: 1 });
  });

  it("a Clerk's are her own Branch's; the Manager's cover every Branch", async () => {
    expect(await summary(f.clerkA)).toMatchObject({ closedToday: 1, inWorkshop: 1 });
    expect(await summary(f.clerkB)).toMatchObject({ closedToday: 1, inWorkshop: 0 });
    expect((await summary(f.clerkB)).latestBills.map((bill) => bill.firstWork)).toEqual(["ถ่ายน้ำมันเครื่อง"]);
  });

  it("list the latest Repair Bills, newest first, with the first work, how many more, and what the Contract Holder owes", async () => {
    const mixed = await closedAt(f.clerkA, [brakeJob, oilChange, brakeJob], "2025-06-10T04:00:00.000Z");
    const { latestBills } = await summary(f.manager);
    expect(latestBills).toHaveLength(LATEST_BILLS);
    expect(latestBills[0]).toMatchObject({
      id: mixed.visitId,
      plate: mixed.plate,
      firstWork: "เปลี่ยนผ้าเบรกหน้า",
      moreWork: 2,
      // Two brake jobs; the oil change is the Cooperative's.
      owedSatang: 240_000,
    });
    // Then Branch B's oil change at 10:00, which owes nothing, then the 00:30 one.
    expect(latestBills.map((bill) => bill.owedSatang)).toEqual([240_000, 0, 120_000]);
    expect(latestBills[0]!.closedAt.getTime()).toBeGreaterThan(latestBills[1]!.closedAt.getTime());
  });

  it("leave a Visit closed without a repair out of the bills, though it closed today", async () => {
    const before = await summary(f.manager);
    const { visitId } = await openCar(f.clerkA);
    expect(await closeWithoutRepair(as(f.clerkA), visitId, "ลูกค้าไม่ซ่อม")).toEqual({ ok: true });
    await prismaUnscoped.visit.update({ where: { id: visitId }, data: { closedAt: new Date("2025-06-10T04:30:00.000Z") } });
    const after = await summary(f.manager);
    expect(after.closedToday).toBe(before.closedToday + 1);
    expect(after.latestBills).toEqual(before.latestBills);
  });

  it("count the Parts Requisitions still in the parts room, until the Mechanic signs", async () => {
    const { visitId } = await openCar(f.clerkA);
    const job = await work(f.clerkA, visitId, brakeJob);
    const sent = await createRequisition(as(f.mechanicA), { workItemId: job, lines: [{ partId: pads, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    expect((await summary(f.clerkA)).requisitions).toBe(1);
    // Another Branch's Clerk does not see it.
    expect((await summary(f.clerkB)).requisitions).toBe(0);

    const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id } });
    const handed = await handOver(as(f.storekeeperA), sent.id, rows.map((row) => ({ lineId: row.id, quantity: row.quantity })));
    if (!handed.ok) throw new Error(handed.error);
    expect((await summary(f.clerkA)).requisitions).toBe(1);

    const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
    const signed = await signForParts(as(f.storekeeperA), sent.id, {
      mechanicId: f.mechanicA.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen: head.handedOverAt!.toISOString(),
    });
    if (!signed.ok) throw new Error(signed.error);
    expect((await summary(f.clerkA)).requisitions).toBe(0);
  });

  it("count drivers' requests from LINE that still wait for an answer, at the Clerk's own Branch", async () => {
    const car = await prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId } });
    const driver = await prismaUnscoped.driver.create({ data: { workshopId: f.workshopId, name: "คนขับ ทดสอบ" } });
    const base = {
      workshopId: f.workshopId,
      branchId: f.clerkA.branchId!,
      carId: car.id,
      driverId: driver.id,
      driverName: driver.name,
      day: new Date("2025-06-12T00:00:00.000Z"),
      half: "MORNING" as const,
    };
    // A draft the driver has not sent yet does not wait on anyone.
    const draft = await prismaUnscoped.appointmentRequest.create({ data: base });
    expect((await summary(f.clerkA)).requests).toBe(0);
    await prismaUnscoped.appointmentRequest.update({
      where: { id: draft.id },
      data: { status: "PENDING", problem: "เบรกมีเสียง", sentAt: NOW },
    });
    expect((await summary(f.clerkA)).requests).toBe(1);
    expect((await summary(f.manager)).requests).toBe(1);
    expect((await summary(f.clerkB)).requests).toBe(0);
  });
});
