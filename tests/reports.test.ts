import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, reopenVisit, setPartPayer, setWorkPayer, visitBill, type Closer } from "@/lib/closing";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { officeVisits } from "@/lib/office";
import { createPart } from "@/lib/parts";
import { can } from "@/lib/permissions";
import { reportBranches, revenueReport } from "@/lib/reports";
import { createRequisition, type LineInput } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 34: the revenue report. One test or more per rule. Everyone, every
 * car, every part and every price here is made up.
 *
 * Each Visit is closed for real and then moved to a day of its own in the
 * past, so the report of that day holds exactly what the test put there.
 */

const run = `rp-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
/** On the Parts List at ฿900. */
let pads: string;
/** On the Parts List at ฿180.50. */
let oil: string;
/** The Contract Holder pays, suggested at ฿1,200. */
let brakeJob: string;
/** The Cooperative pays, suggested at ฿800. */
let oilChange: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });
type Staffed = { clerk: Fixture["clerkA"]; mechanic: Fixture["mechanicA"]; storekeeper?: Fixture["storekeeperA"] };
const atA = (): Staffed => ({ clerk: f.clerkA, mechanic: f.mechanicA, storekeeper: f.storekeeperA });
const atB = (): Staffed => ({ clerk: f.clerkB, mechanic: f.mechanicB });

async function openCar(clerk: Fixture["clerkA"]) {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `8รง${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), { carId: car.id, mileage: "50000", symptom: "เบรกมีเสียง", chargedName: "ผู้ถือสัญญา ทดสอบ" });
  if (!visit.ok) throw new Error(visit.error);
  return visit.id;
}

async function work(who: Staffed, visitId: string, repairTypeId: string) {
  const added = await addWork(as(who.clerk), visitId, { repairTypeId });
  if (!added.ok) throw new Error(added.error);
  return added.id;
}

/** Parts asked for on a piece of work at Branch A, handed over as asked and signed for. */
async function partsFor(workItemId: string, lines: LineInput[]) {
  const sent = await createRequisition(as(f.mechanicA), { workItemId, lines });
  if (!sent.ok) throw new Error(sent.error);
  const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id }, orderBy: { position: "asc" } });
  const handed = await handOver(
    as(f.storekeeperA),
    sent.id,
    rows.map((row) => ({ lineId: row.id, quantity: row.quantity })),
  );
  if (!handed.ok) throw new Error(handed.error);
  const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
  const signed = await signForParts(as(f.storekeeperA), sent.id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: head.handedOverAt!.toISOString(),
  });
  if (!signed.ok) throw new Error(signed.error);
}

async function close(who: Staffed, visitId: string) {
  const result = await closeVisit(as(who.clerk), visitId);
  if (!result.ok) throw new Error(result.error);
}

/** Move a closed Visit to noon, Bangkok time, of `day`. */
const closedOn = (visitId: string, day: string) =>
  prismaUnscoped.visit.update({ where: { id: visitId }, data: { closedAt: new Date(`${day}T05:00:00.000Z`) } });

const report = async (who: Fixture["clerkA"], from: string, to = from, branchId?: string) =>
  (await revenueReport(f.actor(who), from, to, branchId))!;

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const a = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  const b = await createPart(manager, f.workshopId, { name: "น้ำมันเครื่อง (ทดสอบ)", price: "180.50" });
  if (!a.ok || !b.ok) throw new Error("parts");
  pads = a.id;
  oil = b.id;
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

describe("who reads the report", () => {
  it("the Manager and the Clerk hold the permission, and nobody else", () => {
    expect(can("MANAGER", "reports.view")).toBe(true);
    expect(can("CLERK", "reports.view")).toBe(true);
    for (const role of ["MECHANIC", "STOREKEEPER", "SALES"] as const) expect(can(role, "reports.view"), role).toBe(false);
  });

  it("the report refuses a Mechanic and Sales", async () => {
    for (const who of [f.mechanicA, f.salesA]) {
      await expect(revenueReport(f.actor(who), "2025-01-01", "2025-01-01")).rejects.toThrow(AccessError);
      await expect(reportBranches(f.actor(who))).rejects.toThrow(AccessError);
    }
  });
});

describe("revenue is what closed Visits charged, split by Payer", () => {
  const DAY = "2025-03-03";
  let visitId: string;

  beforeAll(async () => {
    // Brake job (Contract Holder) with 2 pads and a typed clip; oil change
    // (Cooperative) with 3 oil, one more pad the Clerk moves onto the
    // Contract Holder.
    visitId = await openCar(f.clerkA);
    const brakes = await work(atA(), visitId, brakeJob);
    const service = await work(atA(), visitId, oilChange);
    await partsFor(brakes, [
      { partId: pads, quantity: 2 },
      { name: "คลิปล็อก", quantity: 4 },
    ]);
    await partsFor(service, [
      { partId: oil, quantity: 3 },
      { partId: pads, quantity: 1 },
    ]);
    const bill = (await visitBill(forStaff(f.actor(f.clerkA)), visitId))!;
    const moved = bill.items[1]!.parts[1]!.lineId;
    expect(await setPartPayer(as(f.clerkA), moved, "CONTRACT_HOLDER")).toEqual({ ok: true });
    await close(atA(), visitId);
    await closedOn(visitId, DAY);
  });

  it("shows what Contract Holders are charged and what the Cooperative pays side by side, work and parts apart", async () => {
    const { total } = await report(f.manager, DAY);
    expect(total.visits).toBe(1);
    expect(total.contractHolder).toEqual({
      workSatang: 120_000,
      partsSatang: 2 * 90_000 + 90_000,
      totalSatang: 120_000 + 270_000,
    });
    expect(total.cooperative).toEqual({ workSatang: 80_000, partsSatang: 3 * 18_050, totalSatang: 80_000 + 54_150 });
    expect(total.revenueSatang).toBe(390_000 + 134_150);
  });

  it("the Contract Holders' side is the total kept on the Repair Bill, as in the office file", async () => {
    const { total } = await report(f.manager, DAY);
    const kept = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId }, select: { totalSatang: true } });
    expect(total.contractHolder.totalSatang).toBe(kept.totalSatang);
    const file = (await officeVisits(f.actor(f.manager), DAY, DAY))!;
    expect(file.reduce((sum, row) => sum + row.owedSatang, 0)).toBe(total.contractHolder.totalSatang);
  });

  it("cost is every part on the bill at its Parts List price, whoever pays; a typed part adds nothing and is counted apart", async () => {
    const { total } = await report(f.manager, DAY);
    expect(total.partsCostSatang).toBe(3 * 90_000 + 3 * 18_050);
    expect(total.unpricedParts).toBe(1);
  });

  it("what is left is revenue minus the parts cost: with no purchase or labour cost, the work prices", async () => {
    const { total } = await report(f.manager, DAY);
    expect(total.leftSatang).toBe(total.revenueSatang - total.partsCostSatang);
    expect(total.leftSatang).toBe(120_000 + 80_000);
  });

  it("a Parts List price changed after closing leaves the report as it was", async () => {
    const manager = forStaff(f.actor(f.manager));
    const before = await report(f.manager, DAY);
    await manager.part.update({ where: { id: pads }, data: { priceSatang: 99_900 } });
    try {
      expect(await report(f.manager, DAY)).toEqual(before);
    } finally {
      await manager.part.update({ where: { id: pads }, data: { priceSatang: 90_000 } });
    }
  });
});

describe("which Visits count", () => {
  const DAY = "2025-04-07";

  it("an open Visit is not in it, and a reopened one leaves it until closed again", async () => {
    const closed = await openCar(f.clerkA);
    await work(atA(), closed, brakeJob);
    await close(atA(), closed);
    await closedOn(closed, DAY);
    const open = await openCar(f.clerkA);
    await work(atA(), open, brakeJob);

    expect((await report(f.manager, DAY)).total).toMatchObject({ visits: 1, revenueSatang: 120_000 });
    expect(await reopenVisit(as(f.manager), closed, "แก้ราคา")).toEqual({ ok: true });
    expect((await report(f.manager, DAY)).total).toMatchObject({ visits: 0, revenueSatang: 0 });
    await close(atA(), closed);
    await closedOn(closed, DAY);
    expect((await report(f.manager, DAY)).total).toMatchObject({ visits: 1, revenueSatang: 120_000 });
  });

  it("a Visit closed without a repair is counted and charges nothing", async () => {
    const day = "2025-04-08";
    const visitId = await openCar(f.clerkA);
    expect(await closeWithoutRepair(as(f.clerkA), visitId, "ลูกค้าไม่ซ่อม")).toEqual({ ok: true });
    await closedOn(visitId, day);
    expect((await report(f.manager, day)).total).toMatchObject({ visits: 1, withoutRepair: 1, revenueSatang: 0, partsCostSatang: 0 });
  });

  it("work the Clerk moved onto the Cooperative is on the Cooperative's side", async () => {
    const day = "2025-04-09";
    const visitId = await openCar(f.clerkA);
    const job = await work(atA(), visitId, brakeJob);
    expect(await setWorkPayer(as(f.clerkA), job, "COOPERATIVE")).toEqual({ ok: true });
    await close(atA(), visitId);
    await closedOn(visitId, day);
    const { total } = await report(f.manager, day);
    expect(total.contractHolder.totalSatang).toBe(0);
    expect(total.cooperative).toEqual({ workSatang: 120_000, partsSatang: 0, totalSatang: 120_000 });
  });
});

describe("days and Branches", () => {
  const FIRST = "2025-05-05";
  const SECOND = "2025-05-06";
  let branchA: string;
  let branchB: string;

  beforeAll(async () => {
    branchA = f.clerkA.branchId!;
    branchB = f.clerkB.branchId!;
    // Branch A: a brake job on the first day. Branch B: an oil change on the
    // first day and a brake job on the second.
    const a = await openCar(f.clerkA);
    await work(atA(), a, brakeJob);
    await close(atA(), a);
    await closedOn(a, FIRST);
    const b1 = await openCar(f.clerkB);
    await work(atB(), b1, oilChange);
    await close(atB(), b1);
    await closedOn(b1, FIRST);
    const b2 = await openCar(f.clerkB);
    await work(atB(), b2, brakeJob);
    await close(atB(), b2);
    await closedOn(b2, SECOND);
  });

  it("gives one row per day that closed a Visit, newest first, adding up to the total", async () => {
    const { total, days } = await report(f.manager, FIRST, SECOND);
    expect(days.map((row) => [row.day, row.visits, row.revenueSatang])).toEqual([
      [SECOND, 1, 120_000],
      [FIRST, 2, 200_000],
    ]);
    expect(days[1]).toMatchObject({ contractHolder: { totalSatang: 120_000 }, cooperative: { totalSatang: 80_000 } });
    expect(total).toMatchObject({ visits: 3, revenueSatang: 320_000, leftSatang: 320_000 });
  });

  it("a day is a Bangkok day: a Visit closed at 00:30 in Bangkok counts on that day, not the one before", async () => {
    const day = "2025-05-20";
    const visitId = await openCar(f.clerkA);
    await work(atA(), visitId, brakeJob);
    await close(atA(), visitId);
    // 00:30 on the 20th in Bangkok is 17:30 UTC on the 19th.
    await prismaUnscoped.visit.update({ where: { id: visitId }, data: { closedAt: new Date("2025-05-19T17:30:00.000Z") } });
    expect((await report(f.manager, day)).days.map((row) => row.day)).toEqual([day]);
    expect((await report(f.manager, "2025-05-19")).total.visits).toBe(0);
  });

  it("the Manager's covers every Branch, or the one named", async () => {
    expect((await report(f.manager, FIRST)).total).toMatchObject({ visits: 2, revenueSatang: 200_000 });
    expect((await report(f.manager, FIRST, FIRST, branchB)).total).toMatchObject({
      visits: 1,
      contractHolder: { totalSatang: 0 },
      cooperative: { totalSatang: 80_000 },
    });
  });

  it("a Clerk's is her own Branch's, even when she names another", async () => {
    expect((await report(f.clerkA, FIRST, SECOND)).total).toMatchObject({ visits: 1, revenueSatang: 120_000 });
    expect((await report(f.clerkA, FIRST, SECOND, branchB)).total).toMatchObject({ visits: 1, revenueSatang: 120_000 });
    expect((await report(f.clerkB, FIRST, SECOND, branchA)).total).toMatchObject({ visits: 2, revenueSatang: 200_000 });
  });

  it("a Clerk can narrow to no Branch but her own; the Manager chooses among all", async () => {
    expect((await reportBranches(f.actor(f.clerkA))).map((branch) => branch.id)).toEqual([branchA]);
    expect((await reportBranches(f.actor(f.manager))).map((branch) => branch.id).sort()).toEqual([branchA, branchB].sort());
  });

  it("a range that is backwards, not a date, or longer than a year gives no report", async () => {
    const manager = f.actor(f.manager);
    expect(await revenueReport(manager, SECOND, FIRST)).toBeNull();
    expect(await revenueReport(manager, "2025-02-30", SECOND)).toBeNull();
    expect(await revenueReport(manager, "2023-01-01", "2025-01-01")).toBeNull();
  });
});
