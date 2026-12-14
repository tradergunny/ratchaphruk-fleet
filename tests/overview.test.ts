import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts, type GivenInput } from "@/lib/handover";
import { managerHome } from "@/lib/manager-home";
import { bangkokDay, dailyOverview } from "@/lib/overview";
import { createPart } from "@/lib/parts";
import { can } from "@/lib/permissions";
import { createRequisition, type LineInput, type Requester } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 20: the Manager's Daily Overview. One test or more per "Done when"
 * line. Everyone and every part here is made up.
 */

const run = `ov-${Date.now()}`;
let f: Fixture;
let pads: string;
let oil: string;
let workItemId: string;
let visitId: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";
const today = todayInput();

const as = (who: Fixture["clerkA"]): Requester => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A requisition from mechanicA, then handed over (and signed) as given. */
async function requisition(
  lines: LineInput[],
  given: ((lineIds: string[]) => GivenInput[]) | null,
  sign: boolean,
  forCar = true,
) {
  const sent = await createRequisition(as(f.mechanicA), { workItemId: forCar ? workItemId : undefined, lines });
  if (!sent.ok) throw new Error(sent.error);
  if (!given) return sent.id;
  const rows = await prismaUnscoped.requisitionLine.findMany({
    where: { requisitionId: sent.id },
    orderBy: { position: "asc" },
  });
  const handed = await handOver(as(f.storekeeperA), sent.id, given(rows.map((row) => row.id)));
  if (!handed.ok) throw new Error(handed.error);
  if (!sign) return sent.id;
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

let asked4given2: string;
let handedNotSigned: string;
let notHanded: string;

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  const a = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  const b = await createPart(manager, f.workshopId, { name: "น้ำมันเบรก (ทดสอบ)", price: "180.50" });
  if (!a.ok || !b.ok) throw new Error("parts");
  pads = a.id;
  oil = b.id;
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: "9ทฉ3001", cooperativeId: coop.id });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(f.clerkA), {
    carId: car.id,
    mileage: "100000",
    symptom: "เบรกมีเสียง",
    chargedName: "ผู้รับผิดชอบ ทดสอบ",
  });
  if (!visit.ok) throw new Error(visit.error);
  visitId = visit.id;
  const work = await addWork(as(f.mechanicA), visit.id, { text: "เปลี่ยนผ้าเบรกหน้า" });
  if (!work.ok) throw new Error(work.error);
  workItemId = work.id;

  // 4 pads asked for, 2 handed over and signed for.
  asked4given2 = await requisition([{ partId: pads, quantity: 4 }], ([line]) => [{ lineId: line!, quantity: 2 }], true);
  // Oil ×3 signed; a typed part not on the list ×1; one unavailable.
  await requisition(
    [
      { partId: oil, quantity: 3 },
      { name: "คลิปล็อก", quantity: 1 },
      { partId: pads, quantity: 1 },
    ],
    ([x, y, z]) => [
      { lineId: x!, quantity: 3 },
      { lineId: y!, quantity: 1 },
      { lineId: z!, quantity: 0 },
    ],
    true,
  );
  // Rags for the workshop, signed: a typed part, no car.
  await requisition([{ name: "ผ้าเช็ดมือ", quantity: 5 }], ([line]) => [{ lineId: line!, quantity: 5 }], true, false);
  // Handed over, not signed; and not handed over at all.
  handedNotSigned = await requisition([{ partId: pads, quantity: 8 }], ([line]) => [{ lineId: line!, quantity: 8 }], false);
  notHanded = await requisition([{ partId: oil, quantity: 9 }], null, false);
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("only what was signed for counts", () => {
  it("counts 2 of the 4 pads asked for, and nothing merely requested or only handed over", async () => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    const padsRows = overview.parts.filter((row) => row.partId === pads);
    expect(padsRows.map((row) => row.quantity)).toEqual([2]);
    expect(padsRows[0]).toMatchObject({ requisitionId: asked4given2, unitSatang: 90000, totalSatang: 180000 });
    // The 8 handed over but unsigned, and the 9 never handed over, are not used.
    expect(overview.parts.some((row) => [handedNotSigned, notHanded].includes(row.requisitionId))).toBe(false);
    // Nor is the part marked unavailable.
    expect(overview.parts.some((row) => row.quantity === 0)).toBe(false);
  });

  it("lists what still waits for handover or signature, including the workshop's own", async () => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    expect(overview.waiting.map((r) => r.id)).toEqual([handedNotSigned, notHanded]);
    const rags = overview.parts.find((row) => row.partName === "ผ้าเช็ดมือ");
    expect(rags).toMatchObject({ plate: null, quantity: 5, totalSatang: null });
  });

  it("counts the car that came in, and only this day", async () => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    expect(overview.carsIn.map((visit) => visit.id)).toEqual([visitId]);
    expect(overview.carsDone).toEqual([]);

    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const before = (await dailyOverview(f.actor(f.manager), f.branchA.id, yesterday))!;
    expect(before.parts).toEqual([]);
    expect(before.carsIn).toEqual([]);
  });

  it("another Branch's day shows none of these", async () => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchB.id, today))!;
    expect(overview.parts).toEqual([]);
    expect(overview.waiting).toEqual([]);
    expect(overview.carsIn).toEqual([]);
  });
});

describe("totals match their rows", () => {
  it("the total, by car and by Mechanic each add up to the rows", async () => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    const rowsTotal = overview.parts.reduce((sum, row) => sum + (row.totalSatang ?? 0), 0);
    const rowsQuantity = overview.parts.reduce((sum, row) => sum + row.quantity, 0);

    // 2 × 900.00 + 3 × 180.50; the two typed parts have no price.
    expect(overview.totalSatang).toBe(2 * 90000 + 3 * 18050);
    expect(overview.totalSatang).toBe(rowsTotal);
    expect(overview.unpriced).toBe(2);

    for (const groups of [overview.byCar, overview.byMechanic]) {
      expect(groups.reduce((sum, g) => sum + g.totalSatang, 0)).toBe(rowsTotal);
      expect(groups.reduce((sum, g) => sum + g.quantity, 0)).toBe(rowsQuantity);
      expect(groups.reduce((sum, g) => sum + g.unpriced, 0)).toBe(2);
    }
    expect(overview.byCar.map((g) => g.label)).toEqual(["9ทฉ3001", null]);
    expect(overview.byMechanic.map((g) => g.label)).toEqual([f.mechanicA.name]);
  });
});

describe("only the Manager opens it", () => {
  it("a Clerk, Mechanic, Storekeeper or Sales login cannot", async () => {
    for (const who of [f.clerkA, f.mechanicA, f.storekeeperA, f.salesA]) {
      expect(can(who.role, "overview.view")).toBe(false);
      await expect(dailyOverview(f.actor(who), f.branchA.id, today)).rejects.toThrow(AccessError);
    }
    expect(can("MANAGER", "overview.view")).toBe(true);
  });

  it("a Bangkok day runs from 17:00 UTC the day before", () => {
    expect(bangkokDay("2026-12-07")).toEqual({
      start: new Date("2026-12-06T17:00:00.000Z"),
      end: new Date("2026-12-07T17:00:00.000Z"),
    });
    expect(bangkokDay("2026-02-30")).toBeNull();
  });
});

describe("the Manager's home", () => {
  it("reads each Branch's figures from its Daily Overview, and the requisitions still open at every Branch, oldest first", async () => {
    const home = await managerHome(f.actor(f.manager));
    const a = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    const rowA = home.branches.find((branch) => branch.id === f.branchA.id);
    expect(rowA).toMatchObject({
      carsIn: a.carsIn.length,
      carsDone: a.carsDone.length,
      waiting: a.waiting.length,
      totalSatang: a.totalSatang,
      unpriced: a.unpriced,
    });
    expect(home.branches.find((branch) => branch.id === f.branchB.id)).toMatchObject({ carsIn: 0, waiting: 0, totalSatang: 0 });
    expect(home.waiting.map((r) => r.id)).toEqual([handedNotSigned, notHanded]);
  });

  it("lists the car as held up by parts, since one requisition is still in the parts room", async () => {
    const home = await managerHome(f.actor(f.manager));
    expect(home.board.inWorkshop.find((visit) => visit.id === visitId)?.status).toBe("WAITING_PARTS");
  });

  it("is the Manager's alone", async () => {
    await expect(managerHome(f.actor(f.clerkA))).rejects.toThrow(AccessError);
  });
});

describe("two Mechanics with the same name", () => {
  it("are counted apart, by who signed, not merged by name", async () => {
    // Staff names need not be unique. Copy mechanicA's name and PIN.
    const source = await prismaUnscoped.staff.findUniqueOrThrow({ where: { id: f.mechanicA.id } });
    const twin = await prismaUnscoped.staff.create({
      data: {
        workshopId: f.workshopId,
        branchId: f.branchA.id,
        name: f.mechanicA.name,
        role: "MECHANIC",
        pinHash: source.pinHash,
        pinSetAt: new Date(),
      },
    });
    const sent = await createRequisition(as(f.mechanicA), { workItemId, lines: [{ partId: oil, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    const [line] = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id } });
    const handed = await handOver(as(f.storekeeperA), sent.id, [{ lineId: line!.id, quantity: 1 }]);
    if (!handed.ok) throw new Error(handed.error);
    const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
    const signed = await signForParts(as(f.storekeeperA), sent.id, {
      mechanicId: twin.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen: head.handedOverAt!.toISOString(),
    });
    if (!signed.ok) throw new Error(signed.error);

    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, today))!;
    expect(overview.byMechanic.map((g) => g.label)).toEqual([f.mechanicA.name, f.mechanicA.name]);
    expect(overview.byMechanic.find((g) => g.key === twin.id)).toMatchObject({ quantity: 1, totalSatang: 18050 });
  });
});
