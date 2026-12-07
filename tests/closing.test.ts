import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { changeContractHolder, createCar, createCooperative } from "@/lib/cars";
import {
  closeVisit,
  closeWithoutRepair,
  listReopenings,
  reopenVisit,
  setPartPayer,
  setWorkPayer,
  setWorkPrice,
  visitBill,
  type Closer,
} from "@/lib/closing";
import { parseDateInput, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { dailyOverview } from "@/lib/overview";
import { createPart } from "@/lib/parts";
import { createRequisition, type LineInput } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork, updateWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 23: the Clerk closes a Visit. One test or more per rule, and per
 * "Done when" line, through each person's own client. Everyone, every price
 * and every part here is made up.
 */

const run = `cl-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let pads: string;
let oil: string;
/** A Repair Type the Contract Holder pays for, suggested at ฿1,200. */
let brakeJob: string;
/** A Repair Type the Cooperative pays for, suggested at ฿800. */
let oilChange: string;
/** A Repair Type with no suggested price. */
let unpricedJob: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });
const clerk = () => as(f.clerkA);

async function openCar() {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `9ทป${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(clerk(), {
    carId: car.id,
    mileage: "100000",
    symptom: "เบรกมีเสียง",
    chargedName: "ผู้รับผิดชอบ ทดสอบ",
  });
  if (!visit.ok) throw new Error(visit.error);
  return { carId: car.id, visitId: visit.id };
}

async function work(visitId: string, input: { repairTypeId?: string; text?: string }) {
  const added = await addWork(as(f.mechanicA), visitId, input);
  if (!added.ok) throw new Error(added.error);
  return added.id;
}

/** Parts asked for on a piece of work, handed over as asked, and signed for unless told not to. */
async function partsFor(workItemId: string, lines: LineInput[], step: "signed" | "handed" | "waiting" = "signed") {
  const sent = await createRequisition(as(f.mechanicA), { workItemId, lines });
  if (!sent.ok) throw new Error(sent.error);
  if (step === "waiting") return sent.id;
  const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id }, orderBy: { position: "asc" } });
  const handed = await handOver(
    as(f.storekeeperA),
    sent.id,
    rows.map((row) => ({ lineId: row.id, quantity: row.quantity })),
  );
  if (!handed.ok) throw new Error(handed.error);
  if (step === "handed") return sent.id;
  const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
  const signed = await signForParts(as(f.storekeeperA), sent.id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: head.handedOverAt!.toISOString(),
  });
  if (!signed.ok) throw new Error(signed.error);
  return sent.id;
}

const bill = async (visitId: string, who = f.clerkA) => (await visitBill(forStaff(f.actor(who)), visitId))!;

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
  const type = (name: string, payer: "CONTRACT_HOLDER" | "COOPERATIVE", suggestedPriceSatang: number | null) =>
    manager.repairType.create({ data: { workshopId: f.workshopId, groupId: group.id, name, payer, suggestedPriceSatang } });
  brakeJob = (await type("เปลี่ยนผ้าเบรกหน้า", "CONTRACT_HOLDER", 120_000)).id;
  oilChange = (await type("ถ่ายน้ำมันเครื่อง", "COOPERATIVE", 80_000)).id;
  unpricedJob = (await type("ตรวจเช็กทั่วไป", "CONTRACT_HOLDER", null)).id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("each piece of work gets a price", () => {
  it("the Repair Type's suggestion fills in, and closing fixes it as the price", async () => {
    const { visitId } = await openCar();
    const id = await work(visitId, { repairTypeId: brakeJob });
    expect((await bill(visitId)).items[0]).toMatchObject({ id, priceSatang: 120_000, suggested: true, changed: null });
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
    const row = await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id } });
    expect(row.priceSatang).toBe(120_000);
    expect(row.priceChangedByStaffId).toBeNull();
  });

  it("the Clerk changes it with no approval, and the change records who and from what amount", async () => {
    const { visitId } = await openCar();
    const id = await work(visitId, { repairTypeId: brakeJob });
    expect(await setWorkPrice(clerk(), id, "1,350.50")).toEqual({ ok: true });
    const item = (await bill(visitId)).items[0]!;
    expect(item).toMatchObject({ priceSatang: 135_050, suggested: false });
    expect(item.changed).toMatchObject({ byName: f.clerkA.name, fromSatang: 120_000 });
    // A second change records the amount it replaced.
    expect(await setWorkPrice(as(f.manager), id, "1400")).toEqual({ ok: true });
    expect((await bill(visitId)).items[0]!.changed).toMatchObject({ byName: f.manager.name, fromSatang: 135_050 });
  });

  it("taking the suggestion, or pricing work that had none, is not a change; a bad amount is refused", async () => {
    const { visitId } = await openCar();
    const suggested = await work(visitId, { repairTypeId: brakeJob });
    const typed = await work(visitId, { text: "ขันน็อตล้อ" });
    expect(await setWorkPrice(clerk(), suggested, "1200")).toEqual({ ok: true });
    expect(await setWorkPrice(clerk(), typed, "150")).toEqual({ ok: true });
    for (const item of (await bill(visitId)).items) expect(item.changed, item.title).toBeNull();
    for (const bad of ["", "abc", "-5", "1.234"]) {
      expect(await setWorkPrice(clerk(), typed, bad), bad).toEqual({ ok: false, error: "invalidPrice" });
    }
  });

  it("work with no price, set or suggested, keeps the Visit from closing", async () => {
    const { visitId } = await openCar();
    const typed = await work(visitId, { text: "ตรวจเสียงดัง" });
    const unsuggested = await work(visitId, { repairTypeId: unpricedJob });
    expect((await bill(visitId)).unpricedWork).toBe(2);
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: false, error: "workUnpriced" });
    await setWorkPrice(clerk(), typed, "0");
    await setWorkPrice(clerk(), unsuggested, "300");
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
  });

  it("work a Mechanic changes into different work drops its old price and takes the new Payer", async () => {
    const { visitId } = await openCar();
    const id = await work(visitId, { repairTypeId: brakeJob });
    await setWorkPrice(clerk(), id, "2000");
    expect(await updateWork({ ...f.actor(f.mechanicA), staffId: f.mechanicA.id, name: f.mechanicA.name }, id, { repairTypeId: oilChange })).toEqual({ ok: true });
    expect((await bill(visitId)).items[0]).toMatchObject({ priceSatang: 80_000, suggested: true, payer: "COOPERATIVE", changed: null });
  });
});

describe("each piece of work has a Payer", () => {
  it("from its Repair Type; typed work starts with the Contract Holder; the Clerk can change it", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    const oilJob = await work(visitId, { repairTypeId: oilChange });
    const typed = await work(visitId, { text: "ซ่อมกระจกมองข้าง" });
    expect((await bill(visitId)).items.map((item) => item.payer)).toEqual(["CONTRACT_HOLDER", "COOPERATIVE", "CONTRACT_HOLDER"]);
    expect(await setWorkPayer(clerk(), oilJob, "CONTRACT_HOLDER")).toEqual({ ok: true });
    expect(await setWorkPayer(clerk(), brakes, "COOPERATIVE")).toEqual({ ok: true });
    expect((await bill(visitId)).items.map((item) => item.payer)).toEqual(["COOPERATIVE", "CONTRACT_HOLDER", "CONTRACT_HOLDER"]);
    expect(typed).toBeTruthy();
  });
});

describe("the parts signed for sit under their work, at Parts List prices", () => {
  it("only parts handed over and signed for, each taking its work's Payer, which the Clerk can change", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [
      { partId: pads, quantity: 2 },
      { name: "คลิปล็อก", quantity: 4 },
    ]);
    await partsFor(brakes, [{ partId: oil, quantity: 9 }], "handed");
    const before = await bill(visitId);
    expect(before.items[0]!.parts).toMatchObject([
      { name: "ผ้าเบรกหน้า (ทดสอบ)", quantity: 2, unitSatang: 90_000, totalSatang: 180_000, payer: "CONTRACT_HOLDER", ownPayer: false },
      { name: "คลิปล็อก", quantity: 4, unitSatang: null, totalSatang: null, payer: "CONTRACT_HOLDER" },
    ]);
    expect(before.unpricedParts).toBe(1);

    const padLine = before.items[0]!.parts[0]!.lineId;
    expect(await setPartPayer(clerk(), padLine, "COOPERATIVE")).toEqual({ ok: true });
    // The work's Payer changing leaves a part with its own Payer as it is...
    await setWorkPayer(clerk(), brakes, "COOPERATIVE");
    let parts = (await bill(visitId)).items[0]!.parts;
    expect(parts.map((part) => [part.payer, part.ownPayer])).toEqual([
      ["COOPERATIVE", true],
      ["COOPERATIVE", false],
    ]);
    // ...and the same Payer as the work makes it follow the work again.
    await setPartPayer(clerk(), padLine, "COOPERATIVE");
    await setWorkPayer(clerk(), brakes, "CONTRACT_HOLDER");
    parts = (await bill(visitId)).items[0]!.parts;
    expect(parts.map((part) => part.payer)).toEqual(["CONTRACT_HOLDER", "CONTRACT_HOLDER"]);
  });

  it("closing fixes each part's price: a later Parts List change leaves the bill as it was", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [{ partId: pads, quantity: 1 }]);
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
    await forStaff(f.actor(f.manager)).part.update({ where: { id: pads }, data: { priceSatang: 99_900 } });
    try {
      const after = await bill(visitId);
      expect(after.items[0]!.parts[0]).toMatchObject({ unitSatang: 90_000 });
      expect(after.owedSatang).toBe(120_000 + 90_000);
    } finally {
      await forStaff(f.actor(f.manager)).part.update({ where: { id: pads }, data: { priceSatang: 90_000 } });
    }
  });
});

describe("the total is only what the Contract Holder owes", () => {
  it("leaves out work and parts the Cooperative pays for", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    const oilJob = await work(visitId, { repairTypeId: oilChange });
    await partsFor(brakes, [{ partId: pads, quantity: 2 }]);
    await partsFor(oilJob, [{ partId: oil, quantity: 4 }]);
    const open = await bill(visitId);
    // Contract Holder: brakes ฿1,200 + pads 2 × ฿900. Cooperative: oil change ฿800 + oil 4 × ฿180.50.
    expect(open.owedSatang).toBe(120_000 + 180_000);
    expect(open.cooperativeSatang).toBe(80_000 + 72_200);
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
    const row = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } });
    expect(row).toMatchObject({ totalSatang: 300_000, closedByStaffId: f.clerkA.id, closedByName: f.clerkA.name, noRepairReason: null });
  });

  it("a closed Visit counts as done that day in the Manager's Daily Overview", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, todayInput()))!;
    expect(overview.carsDone.map((visit) => visit.id)).toContain(visitId);
  });

  it("a Visit with only Cooperative-paid work closes with a zero total", async () => {
    const { visitId } = await openCar();
    const oilJob = await work(visitId, { repairTypeId: oilChange });
    await partsFor(oilJob, [{ partId: oil, quantity: 4 }]);
    expect((await bill(visitId)).owedSatang).toBe(0);
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } })).totalSatang).toBe(0);
  });
});

describe("a Visit with no work", () => {
  it("cannot be closed with a bill", async () => {
    const { visitId } = await openCar();
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: false, error: "noWork" });
  });

  it("closes with a reason and no bill when the car left without a repair", async () => {
    const { visitId } = await openCar();
    expect(await closeWithoutRepair(clerk(), visitId, "  ")).toEqual({ ok: false, error: "reasonRequired" });
    expect(await closeWithoutRepair(clerk(), visitId, "ก".repeat(201))).toEqual({ ok: false, error: "reasonTooLong" });
    expect(await closeWithoutRepair(clerk(), visitId, " ลูกค้า  ขอนำรถกลับก่อน ")).toEqual({ ok: true });
    const row = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } });
    expect(row).toMatchObject({ noRepairReason: "ลูกค้า ขอนำรถกลับก่อน", totalSatang: null, closedByName: f.clerkA.name });
    expect(row.closedAt).not.toBeNull();
  });

  it("but a Visit with work cannot leave as 'no repair'", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    expect(await closeWithoutRepair(clerk(), visitId, "ลูกค้าไม่ซ่อม")).toEqual({ ok: false, error: "hasWork" });
  });
});

describe("a requisition still in the parts room", () => {
  it("warns the Clerk with how many before closing, and closes when the Clerk goes ahead", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [{ partId: pads, quantity: 1 }], "waiting");
    await partsFor(brakes, [{ partId: oil, quantity: 1 }], "handed");
    expect((await bill(visitId)).pending).toBe(2);
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: false, error: "pendingRequisitions", pending: 2 });
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } })).closedAt).toBeNull();
    expect(await closeVisit(clerk(), visitId, { despitePending: true })).toEqual({ ok: true });
  });
});

describe("parts signed after a 'close anyway'", () => {
  it("stay off the closed bill, and join it if the Visit is reopened", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [{ partId: pads, quantity: 1 }]);
    const late = await partsFor(brakes, [{ partId: oil, quantity: 2 }], "handed");
    expect(await closeVisit(clerk(), visitId, { despitePending: true })).toEqual({ ok: true });

    // The Mechanic signs for the late parts after closing.
    const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: late } });
    const signed = await signForParts(as(f.storekeeperA), late, {
      mechanicId: f.mechanicA.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen: head.handedOverAt!.toISOString(),
    });
    expect(signed.ok).toBe(true);
    const closed = await bill(visitId);
    expect(closed.items[0]!.parts.map((part) => part.name)).toEqual(["ผ้าเบรกหน้า (ทดสอบ)"]);
    expect(closed.owedSatang).toBe(120_000 + 90_000);
    expect(closed.unpricedParts).toBe(0);

    await reopenVisit(as(f.manager), visitId, "อะไหล่มาเพิ่มหลังปิด");
    const reopened = await bill(visitId);
    expect(reopened.items[0]!.parts.map((part) => [part.name, part.unitSatang])).toEqual([
      ["ผ้าเบรกหน้า (ทดสอบ)", 90_000],
      ["น้ำมันเครื่อง (ทดสอบ)", 18_050],
    ]);
  });
});

describe("a closed Visit", () => {
  it("cannot be changed by the Clerk: no price, Payer, work or second closing", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [{ partId: pads, quantity: 1 }]);
    const line = (await bill(visitId)).items[0]!.parts[0]!.lineId;
    await closeVisit(clerk(), visitId);
    expect(await setWorkPrice(clerk(), brakes, "1")).toEqual({ ok: false, error: "visitClosed" });
    expect(await setWorkPayer(clerk(), brakes, "COOPERATIVE")).toEqual({ ok: false, error: "visitClosed" });
    expect(await setPartPayer(clerk(), line, "COOPERATIVE")).toEqual({ ok: false, error: "visitClosed" });
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: false, error: "visitClosed" });
    expect(await closeWithoutRepair(clerk(), visitId, "x")).toEqual({ ok: false, error: "visitClosed" });
    expect(await addWork({ ...clerk() }, visitId, { text: "งานเพิ่ม" })).toEqual({ ok: false, error: "visitClosed" });
  });

  it("is reopened by a Manager only, with the reason kept, and can then change and close again", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    await expect(reopenVisit(clerk(), visitId, "แก้ราคา")).rejects.toThrow(AccessError);
    expect(await reopenVisit(as(f.manager), visitId, " ")).toEqual({ ok: false, error: "reasonRequired" });
    expect(await reopenVisit(as(f.manager), visitId, "ราคาผิด ต้องแก้")).toEqual({ ok: true });
    expect(await reopenVisit(as(f.manager), visitId, "อีกครั้ง")).toEqual({ ok: false, error: "notClosed" });

    const [reopening] = await listReopenings(forStaff(f.actor(f.clerkA)), visitId);
    expect(reopening).toMatchObject({ reason: "ราคาผิด ต้องแก้", reopenedByName: f.manager.name, totalSatang: 120_000 });
    expect(await setWorkPrice(clerk(), brakes, "1000")).toEqual({ ok: true });
    expect(await closeVisit(clerk(), visitId)).toEqual({ ok: true });
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } })).totalSatang).toBe(100_000);
  });

  it("only the counter closes; the Mechanic and the Storekeeper cannot", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(closeVisit(as(who), visitId), who.role).rejects.toThrow(AccessError);
    }
  });

  it("a Clerk of another Branch cannot reach it", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    expect(await closeVisit(as(f.clerkB), visitId)).toEqual({ ok: false, error: "notFound" });
    expect(await setWorkPrice(as(f.clerkB), brakes, "1")).toEqual({ ok: false, error: "notFound" });
  });
});

describe("a closed Visit keeps the name it charged", () => {
  it("whatever the car's records say later, and the database refuses a change", async () => {
    const { carId, visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    const changed = await changeContractHolder(
      forStaff(f.actor(f.clerkA)),
      f.workshopId,
      carId,
      { name: "ผู้ถือสัญญาใหม่ ทดสอบ" },
      parseDateInput("2026-12-01"),
    );
    expect(changed.ok).toBe(true);
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } })).chargedName).toBe("ผู้รับผิดชอบ ทดสอบ");
    await expect(
      prismaUnscoped.visit.update({ where: { id: visitId }, data: { chargedName: "ชื่ออื่น" } }),
    ).rejects.toThrow(/keeps the name it charged/);
  });
});
