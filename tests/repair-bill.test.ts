import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, reopenVisit, setWorkPrice, type Closer } from "@/lib/closing";
import { can } from "@/lib/permissions";
import { repairBill } from "@/lib/repair-bill";
import th from "@/messages/th.json";
import en from "@/messages/en.json";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { createPart } from "@/lib/parts";
import { createRequisition, type LineInput } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 24: the printed Repair Bill. One test or more per rule and per
 * "Done when" line. Everyone, every price and every part here is made up.
 */

const run = `rb-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let pads: string;
let oil: string;
/** A Repair Type the Contract Holder pays for, suggested at ฿1,200. */
let brakeJob: string;
/** A Repair Type the Cooperative pays for, suggested at ฿800. */
let oilChange: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });
const clerk = () => as(f.clerkA);

async function openCar() {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `9ทบ${1000 + ++plates}`,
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

const printed = async (visitId: string, who = f.clerkA) => repairBill(f.actor(who), visitId);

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
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("what the bill shows", () => {
  it("the car, the Contract Holder, each piece of work with its parts and prices, the date and the reference", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await partsFor(brakes, [{ partId: pads, quantity: 2 }]);
    await closeVisit(clerk(), visitId);
    const bill = (await printed(visitId))!;
    const visit = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } });
    expect(bill).toMatchObject({
      number: visit.number,
      revision: 0,
      closedAt: visit.closedAt,
      closedByName: f.clerkA.name,
      plate: expect.stringMatching(/^9ทบ1\d{3}$/),
      cooperativeName: "สหกรณ์ทดสอบ",
      mileageKm: 100000,
      chargedName: "ผู้รับผิดชอบ ทดสอบ",
      branchName: "สาขา A",
    });
    expect(bill.items).toMatchObject([
      {
        title: "เปลี่ยนผ้าเบรกหน้า",
        priceSatang: 120_000,
        parts: [{ name: "ผ้าเบรกหน้า (ทดสอบ)", quantity: 2, unitSatang: 90_000, totalSatang: 180_000 }],
      },
    ]);
  });

  it("work for both Payers shows both, marks the Cooperative's, and totals only the Contract Holder's", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    const oilJob = await work(visitId, { repairTypeId: oilChange });
    await partsFor(brakes, [{ partId: pads, quantity: 1 }]);
    await partsFor(oilJob, [{ partId: oil, quantity: 4 }]);
    await closeVisit(clerk(), visitId);
    const bill = (await printed(visitId))!;
    expect(bill.items.map((item) => [item.title, item.payer, item.parts.map((part) => part.payer)])).toEqual([
      ["เปลี่ยนผ้าเบรกหน้า", "CONTRACT_HOLDER", ["CONTRACT_HOLDER"]],
      ["ถ่ายน้ำมันเครื่อง", "COOPERATIVE", ["COOPERATIVE"]],
    ]);
    expect(bill.owedSatang).toBe(120_000 + 90_000);
    expect(bill.cooperativeSatang).toBe(80_000 + 4 * 18_050);
  });
});

describe("a cost, never a payment", () => {
  it("nothing the bill prints says receipt or shows whether anything was paid", () => {
    const words = [th.bill, en.bill].flatMap((namespace) => Object.values(namespace)).join(" ");
    expect(words).not.toMatch(/ใบเสร็จ|receipt|ชำระ|จ่ายแล้ว|ค้างจ่าย|paid|payment|balance|due/i);
  });

  it("the bill carries no payment field at all", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    const bill = (await printed(visitId))!;
    expect(Object.keys(bill).filter((key) => /paid|payment|receipt|balance/i.test(key))).toEqual([]);
  });
});

describe("when there is a bill", () => {
  it("a Visit that owes nothing still has one, with a zero total (printing it is optional)", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: oilChange });
    await closeVisit(clerk(), visitId);
    expect((await printed(visitId))!.owedSatang).toBe(0);
  });

  it("not while the Visit is open, and never for a car that left without a repair", async () => {
    const open = await openCar();
    await work(open.visitId, { repairTypeId: brakeJob });
    expect(await printed(open.visitId)).toBeNull();
    const left = await openCar();
    await closeWithoutRepair(clerk(), left.visitId, "ลูกค้านำรถกลับ");
    expect(await printed(left.visitId)).toBeNull();
  });

  it("a reopened and corrected bill prints with a revision mark", async () => {
    const { visitId } = await openCar();
    const brakes = await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    await reopenVisit(as(f.manager), visitId, "แก้ราคา");
    await setWorkPrice(clerk(), brakes, "1000");
    await closeVisit(clerk(), visitId);
    expect(await printed(visitId)).toMatchObject({ revision: 1, owedSatang: 100_000 });
    await reopenVisit(as(f.manager), visitId, "แก้อีกครั้ง");
    await closeVisit(clerk(), visitId);
    expect((await printed(visitId))!.revision).toBe(2);
  });

  it("only those who see prices print it; another Branch's Clerk cannot reach it", async () => {
    const { visitId } = await openCar();
    await work(visitId, { repairTypeId: brakeJob });
    await closeVisit(clerk(), visitId);
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      expect(can(who.role, "bill.print"), who.role).toBe(false);
      await expect(printed(visitId, who), who.role).rejects.toThrow(AccessError);
    }
    expect(await printed(visitId, f.manager)).not.toBeNull();
    expect(await printed(visitId, f.clerkB)).toBeNull();
  });
});
