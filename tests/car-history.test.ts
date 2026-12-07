import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { carHistory } from "@/lib/car-history";
import { changeContractHolder, createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, type Closer } from "@/lib/closing";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { createPart } from "@/lib/parts";
import { createRequisition } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 25: the car's page, one history across Contract Holders and
 * Branches. Everyone, every car and every price here is made up.
 */

const run = `ch-${Date.now()}`;
let f: Fixture;
let coopId: string;
let pads: string;
let brakeJob: string;
let plates = 0;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });

async function newCar() {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `7ปก${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  return car.id;
}

async function visit(carId: string, clerk: Fixture["clerkA"], chargedName: string, mileage: string) {
  const opened = await openVisit(as(clerk), { carId, mileage, symptom: "เบรกมีเสียง", chargedName });
  if (!opened.ok) throw new Error(opened.error);
  return opened.id;
}

/** A brake job with two pads signed for, closed by Branch A's Clerk. */
async function repairedAtA(visitId: string) {
  const added = await addWork(as(f.mechanicA), visitId, { repairTypeId: brakeJob });
  if (!added.ok) throw new Error(added.error);
  const sent = await createRequisition(as(f.mechanicA), { workItemId: added.id, lines: [{ partId: pads, quantity: 2 }] });
  if (!sent.ok) throw new Error(sent.error);
  const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id } });
  const handed = await handOver(as(f.storekeeperA), sent.id, rows.map((row) => ({ lineId: row.id, quantity: row.quantity })));
  if (!handed.ok) throw new Error(handed.error);
  const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
  const signed = await signForParts(as(f.storekeeperA), sent.id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: head.handedOverAt!.toISOString(),
  });
  if (!signed.ok) throw new Error(signed.error);
  const closed = await closeVisit(as(f.clerkA), visitId);
  if (!closed.ok) throw new Error(closed.error);
}

const history = async (carId: string, who: Fixture["clerkA"] = f.clerkA) => (await carHistory(f.actor(who), carId))!;

/** Every key anywhere in a value, however deep. */
function keysIn(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keysIn(item, into);
  else if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const [key, inner] of Object.entries(value)) {
      into.add(key);
      keysIn(inner, into);
    }
  }
  return into;
}

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const part = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  if (!part.ok) throw new Error(part.error);
  pads = part.id;
  const group = await manager.repairGroup.create({ data: { workshopId: f.workshopId, name: "ทดสอบ" } });
  brakeJob = (
    await manager.repairType.create({
      data: { workshopId: f.workshopId, groupId: group.id, name: "เปลี่ยนผ้าเบรกหน้า", payer: "CONTRACT_HOLDER", suggestedPriceSatang: 120_000 },
    })
  ).id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("one history for the car", () => {
  it("a car with two Contract Holders over time shows one history, with the right name on each Visit", async () => {
    const carId = await newCar();
    const db = forStaff(f.actor(f.clerkA));
    const first = await changeContractHolder(db, f.workshopId, carId, { name: "สมศรี ทดสอบ" }, new Date("2026-01-01"));
    if (!first.ok) throw new Error(first.error);
    const before = await visit(carId, f.clerkA, "สมศรี ทดสอบ", "100000");
    await closeWithoutRepair(as(f.clerkA), before, "ลูกค้าไม่ซ่อม");
    const second = await changeContractHolder(db, f.workshopId, carId, { name: "มานะ ทดสอบ" }, new Date("2026-06-01"));
    if (!second.ok) throw new Error(second.error);
    const after = await visit(carId, f.clerkA, "มานะ ทดสอบ", "120000");

    const seen = await history(carId);
    expect(seen.visits.map((v) => [v.id, v.chargedName])).toEqual([
      [after, "มานะ ทดสอบ"],
      [before, "สมศรี ทดสอบ"],
    ]);
    expect(seen.contract?.driver.name).toBe("มานะ ทดสอบ");
    expect(seen.contract?.startsOn).toEqual(new Date("2026-06-01"));
    expect(seen.lastMileageKm).toBe(120000);
  });

  it("a car seen at two Branches shows both, to a Clerk of either Branch, and says which are in their reach", async () => {
    const carId = await newCar();
    const atA = await visit(carId, f.clerkA, "ผู้ถือสัญญา ทดสอบ", "50000");
    await closeWithoutRepair(as(f.clerkA), atA, "ลูกค้าไม่ซ่อม");
    const atB = await visit(carId, f.clerkB, "ผู้ถือสัญญา ทดสอบ", "52000");

    for (const clerk of [f.clerkA, f.clerkB]) {
      const seen = await history(carId, clerk);
      expect(seen.visits.map((v) => [v.id, v.branchName])).toEqual([
        [atB, "สาขา B"],
        [atA, "สาขา A"],
      ]);
      expect(seen.visits.map((v) => v.inReach)).toEqual(clerk === f.clerkA ? [false, true] : [true, false]);
    }
    expect((await history(carId, f.manager)).visits.every((v) => v.inReach)).toBe(true);
  });

  it("shows each Visit's work and the parts signed for under it, with prices and what was owed for the counter", async () => {
    const carId = await newCar();
    const visitId = await visit(carId, f.clerkA, "ผู้ถือสัญญา ทดสอบ", "80000");
    await repairedAtA(visitId);

    const [seen] = (await history(carId)).visits;
    expect(seen.closedAt).not.toBeNull();
    expect(seen.work).toMatchObject([
      {
        title: "เปลี่ยนผ้าเบรกหน้า",
        payer: "CONTRACT_HOLDER",
        priceSatang: 120_000,
        parts: [{ name: "ผ้าเบรกหน้า (ทดสอบ)", quantity: 2, totalSatang: 180_000 }],
      },
    ]);
    expect(seen.owedSatang).toBe(300_000);
  });

  it("a Mechanic sees the work and parts but no price, and none of the people behind the car", async () => {
    const carId = await newCar();
    const visitId = await visit(carId, f.clerkA, "ผู้ถือสัญญา ทดสอบ", "90000");
    await repairedAtA(visitId);

    const seen = await history(carId, f.mechanicA);
    expect(seen.visits[0].work[0]).toMatchObject({ title: "เปลี่ยนผ้าเบรกหน้า", parts: [{ name: "ผ้าเบรกหน้า (ทดสอบ)", quantity: 2 }] });
    expect([...keysIn(seen)].filter((key) => /Satang$/.test(key))).toEqual([]);
    expect(seen.contract).toBeNull();
    expect(seen.regularDrivers).toBeNull();
    expect(seen.visits[0].chargedName).toBeNull();
    // The counter, on the same car, does see them.
    expect([...keysIn(await history(carId))].some((key) => /Satang$/.test(key))).toBe(true);
  });

  it("only the Manager, the Clerk and the Mechanic open it; a car not in the Workshop has none", async () => {
    const carId = await newCar();
    for (const who of [f.salesA, f.storekeeperA]) {
      await expect(carHistory(f.actor(who), carId)).rejects.toBeInstanceOf(AccessError);
    }
    expect(await carHistory(f.actor(f.clerkA), "no-such-car")).toBeNull();
    const seen = await history(carId);
    expect(seen.visits).toEqual([]);
    expect(seen.lastMileageKm).toBeNull();
  });
});
