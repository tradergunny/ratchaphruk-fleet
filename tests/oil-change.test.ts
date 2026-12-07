import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { makeAppointment, type Booker } from "@/lib/appointments";
import { createCar, createCooperative } from "@/lib/cars";
import { addDaysInput, parseDateInput, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import type { LinePush } from "@/lib/line-messages";
import {
  DUE_WITHIN_DAYS,
  estimateOilChange,
  isDue,
  oilChangeInterval,
  oilChangeList,
  oilChangeRepairType,
  setOilChangeInterval,
  setOilChangeTypes,
} from "@/lib/oil-change";
import { can } from "@/lib/permissions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 31: oil change due by mileage, suggested as an Appointment. One test
 * or more per rule and per "Done when" line. Every car, reading and interval
 * here is made up; the workshop's own interval is not known yet.
 */

const run = `oc-${Date.now()}`;
let f: Fixture;
let coopId: string;
let oilTypeId: string;
let brakeTypeId: string;
let plates = 0;

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const day = (input: string) => parseDateInput(input)!;
const as = (who: Fixture["clerkA"]): Booker => ({ ...f.actor(who), staffId: who.id, name: who.name });
const noLine: LinePush = async () => false;

async function newCar() {
  const made = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `6ภก${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!made.ok) throw new Error(made.error);
  return { carId: made.id, plate: made.plate };
}

/**
 * A finished Visit of a car `ago` days back, at a Branch, with a mileage
 * reading (or none) and some work. Opened the real way, then dated back and
 * closed straight in the database.
 */
async function pastVisit(
  carId: string,
  ago: number,
  mileageKm: number | null,
  work: { repairTypeId: string } | { text: string } | null,
  clerk: Fixture["clerkA"] = f.clerkA,
) {
  const opened = await openVisit(as(clerk), {
    carId,
    mileage: mileageKm == null ? "" : String(mileageKm),
    missingReason: mileageKm == null ? "DISPLAY_BROKEN" : undefined,
    symptom: "ตรวจตามระยะ",
    chargedName: "ผู้ขับ ตัวอย่าง",
  });
  if (!opened.ok) throw new Error(opened.error);
  if (work) {
    const added = await addWork(as(clerk), opened.id, work);
    if (!added.ok) throw new Error(added.error);
  }
  await prismaUnscoped.visit.update({ where: { id: opened.id }, data: { openedAt: daysAgo(ago) } });
  await prismaUnscoped.visit.update({ where: { id: opened.id }, data: f.closedNow() });
  return opened.id;
}

const list = (who: Fixture["clerkA"]) => oilChangeList(forStaff(f.actor(who)), f.actor(who), NOW);

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const group = await prismaUnscoped.repairGroup.create({ data: { workshopId: f.workshopId, name: "บำรุงตามระยะ" } });
  const oil = await prismaUnscoped.repairType.create({
    data: { workshopId: f.workshopId, groupId: group.id, name: "ถ่ายน้ำมันเครื่อง", countsAsOilChange: true },
  });
  const brakes = await prismaUnscoped.repairType.create({
    data: { workshopId: f.workshopId, groupId: group.id, name: "เปลี่ยนผ้าเบรก" },
  });
  oilTypeId = oil.id;
  brakeTypeId = brakes.id;
});

afterAll(async () => {
  await f.cleanup();
});

describe("the estimate (rule: an estimated date from the interval and km per day)", () => {
  const at = (days: number) => new Date(Date.UTC(2026, 0, 1, 3) + days * DAY);

  it("a car with two mileage readings and a past oil change gets an estimated due date", () => {
    // 10,000 km on day 0 (the oil change) and 15,000 km on day 50: 100 km a
    // day. With 8,000 km between changes it is due at 18,000 km, 30 days
    // after the latest reading: day 80.
    const estimate = estimateOilChange(
      [
        { at: at(50), km: 15_000 },
        { at: at(0), km: 10_000 },
      ],
      { at: at(0), km: 10_000 },
      8_000,
    );
    expect(estimate).toMatchObject({ kind: "estimated", kmPerDay: 100 });
    expect(estimate.kind === "estimated" && todayInput(estimate.dueOn)).toBe(todayInput(at(80)));
  });

  it("projects from the latest reading, never from a mileage for today", () => {
    // The same car, read again on day 60 at 17,000 km: 7,000 km in 60 days.
    // The date moves with the readings, not with how many days have passed.
    const estimate = estimateOilChange(
      [
        { at: at(0), km: 10_000 },
        { at: at(60), km: 17_000 },
      ],
      { at: at(0), km: 10_000 },
      8_000,
    );
    expect(estimate.kind).toBe("estimated");
    if (estimate.kind !== "estimated") return;
    expect(estimate.kmPerDay).toBeCloseTo(7_000 / 60);
    expect(todayInput(estimate.dueOn)).toBe(todayInput(new Date(at(60).getTime() + (1_000 / (7_000 / 60)) * DAY)));
  });

  it("an oil change whose Visit had no reading counts the interval's worth of days from that Visit", () => {
    const estimate = estimateOilChange(
      [
        { at: at(0), km: 10_000 },
        { at: at(50), km: 15_000 },
      ],
      { at: at(20), km: null },
      5_000,
    );
    expect(estimate.kind === "estimated" && todayInput(estimate.dueOn)).toBe(todayInput(at(70)));
  });

  it("an overdue car gets a date in the past, not a countdown", () => {
    const estimate = estimateOilChange(
      [
        { at: at(0), km: 10_000 },
        { at: at(100), km: 30_000 },
      ],
      { at: at(0), km: 10_000 },
      8_000,
    );
    expect(estimate.kind === "estimated" && todayInput(estimate.dueOn)).toBe(todayInput(at(40)));
  });

  it("a car that barely moves gets a far date, never none, and is not due", () => {
    // 1 km in 30 days with 100,000 km between changes: thousands of years ahead.
    const estimate = estimateOilChange(
      [
        { at: at(0), km: 10_000 },
        { at: at(30), km: 10_001 },
      ],
      { at: at(0), km: 10_000 },
      100_000,
    );
    expect(estimate.kind).toBe("estimated");
    if (estimate.kind !== "estimated") return;
    expect(estimate.dueOn).toBeInstanceOf(Date);
    expect(todayInput(estimate.dueOn)).toBe("9999-12-30");
    expect(isDue(estimate.dueOn, NOW)).toBe(false);
  });

  it("a car with fewer than two readings is not enough readings, not guessed", () => {
    expect(estimateOilChange([], null, 8_000)).toEqual({ kind: "notEnoughReadings" });
    expect(estimateOilChange([{ at: at(0), km: 10_000 }], { at: at(0), km: 10_000 }, 8_000)).toEqual({
      kind: "notEnoughReadings",
    });
  });

  it("two readings less than a day apart are not enough either", () => {
    const readings = [
      { at: at(0), km: 10_000 },
      { at: new Date(at(0).getTime() + 3 * 60 * 60 * 1000), km: 10_050 },
    ];
    expect(estimateOilChange(readings, { at: at(0), km: 10_000 }, 8_000)).toEqual({ kind: "notEnoughReadings" });
  });

  it("readings that do not go up give no date", () => {
    const readings = [
      { at: at(0), km: 10_000 },
      { at: at(30), km: 10_000 },
    ];
    expect(estimateOilChange(readings, { at: at(0), km: 10_000 }, 8_000)).toEqual({ kind: "readingsUnclear" });
  });

  it("with no oil change on record there is no date", () => {
    const readings = [
      { at: at(0), km: 10_000 },
      { at: at(30), km: 13_000 },
    ];
    expect(estimateOilChange(readings, null, 8_000)).toEqual({ kind: "noOilChange" });
  });

  it("is due when the date is no more than the window ahead, or past", () => {
    const today = todayInput(NOW);
    expect(isDue(day(addDaysInput(today, -30)), NOW)).toBe(true);
    expect(isDue(day(addDaysInput(today, DUE_WITHIN_DAYS)), NOW)).toBe(true);
    expect(isDue(day(addDaysInput(today, DUE_WITHIN_DAYS + 1)), NOW)).toBe(false);
  });
});

describe("the interval is a setting of the Workshop", () => {
  it("starts unset: nothing is due until a Manager sets it", async () => {
    const car = await newCar();
    await pastVisit(car.carId, 90, 50_000, { repairTypeId: oilTypeId });
    await pastVisit(car.carId, 30, 56_000, null);
    expect(await oilChangeInterval(forStaff(f.actor(f.clerkA)))).toBeNull();
    expect(await list(f.clerkA)).toEqual({ intervalKm: null, due: [], unknown: [] });
  });

  it("a Manager sets it, and clears it again with an empty value", async () => {
    expect(await setOilChangeInterval(f.actor(f.manager), "7,000")).toEqual({ ok: true });
    expect(await oilChangeInterval(forStaff(f.actor(f.salesA)))).toBe(7_000);
    expect(await setOilChangeInterval(f.actor(f.manager), "")).toEqual({ ok: true });
    expect(await oilChangeInterval(forStaff(f.actor(f.manager)))).toBeNull();
  });

  it("refuses what is not a sensible number of km", async () => {
    for (const typed of ["abc", "0", "-5000", "12.5", "100", "1000000"]) {
      expect(await setOilChangeInterval(f.actor(f.manager), typed)).toEqual({ ok: false, error: "invalidInterval" });
    }
    expect(await oilChangeInterval(forStaff(f.actor(f.manager)))).toBeNull();
  });

  it("only a Manager may change it, and the database refuses a non-positive one", async () => {
    for (const who of [f.clerkA, f.salesA, f.mechanicA]) {
      await expect(setOilChangeInterval(f.actor(who), "8000")).rejects.toBeInstanceOf(AccessError);
    }
    expect(can("MANAGER", "workshop.settings")).toBe(true);
    await expect(
      prismaUnscoped.workshop.update({ where: { id: f.workshopId }, data: { oilChangeIntervalKm: 0 } }),
    ).rejects.toThrow();
  });

  it("is the Workshop's own: setting it in one Workshop leaves another unset", async () => {
    const other = await createFixture(`${run}-other`);
    try {
      await setOilChangeInterval(f.actor(f.manager), "9000");
      expect(await oilChangeInterval(forStaff(other.actor(other.manager)))).toBeNull();
    } finally {
      await setOilChangeInterval(f.actor(f.manager), "");
      await other.cleanup();
    }
  });
});

describe("the list of cars due (rule: the Clerk or Sales sees them and books from it)", () => {
  let due: { carId: string; plate: string };
  let oneReading: { carId: string; plate: string };
  let typedOnly: { carId: string; plate: string };
  let later: { carId: string; plate: string };

  beforeAll(async () => {
    // 5,000 km in 50 days: 100 km a day. Oil changed at 40,000 km 70 days
    // ago; with 8,000 km it is due at 48,000 km, 30 days after the latest
    // reading (45,000 km, 20 days ago): 10 days from now. Its readings come
    // from both Branches.
    due = await newCar();
    await pastVisit(due.carId, 70, 40_000, { repairTypeId: oilTypeId }, f.clerkB);
    await pastVisit(due.carId, 20, 45_000, { repairTypeId: brakeTypeId }, f.clerkA);
    // One reading only.
    oneReading = await newCar();
    await pastVisit(oneReading.carId, 30, 20_000, { repairTypeId: oilTypeId });
    // Typed work that says "oil change" is not an oil change on record.
    typedOnly = await newCar();
    await pastVisit(typedOnly.carId, 60, 30_000, { text: "ถ่ายน้ำมันเครื่อง" });
    await pastVisit(typedOnly.carId, 10, 33_000, null);
    // Oil changed yesterday: due in about 80 days, so not listed as due.
    later = await newCar();
    await pastVisit(later.carId, 41, 10_000, null);
    await pastVisit(later.carId, 1, 14_000, { repairTypeId: oilTypeId });
    await setOilChangeInterval(f.actor(f.manager), "8000");
  });

  afterAll(async () => {
    await setOilChangeInterval(f.actor(f.manager), "");
  });

  it("Sales sees the car due, on its estimated date, from readings at every Branch", async () => {
    const result = await list(f.salesA);
    expect(result.intervalKm).toBe(8_000);
    const row = result.due.find((car) => car.carId === due.carId)!;
    expect(row).toBeDefined();
    expect(row.kmPerDay).toBeCloseTo(100);
    expect(todayInput(row.dueOn)).toBe(todayInput(daysAgo(-10)));
    expect(row.lastOilChange.km).toBe(40_000);
    expect(row.appointment).toBeNull();
    expect(result.due.some((car) => car.carId === later.carId)).toBe(false);
    expect(result.unknown.some((car) => car.carId === later.carId)).toBe(false);
  });

  it("the Clerk of either Branch and the Manager see the same", async () => {
    for (const who of [f.clerkA, f.clerkB, f.manager]) {
      const result = await list(who);
      expect(result.due.map((car) => car.carId)).toContain(due.carId);
    }
  });

  it("a car with fewer than two readings is listed as not enough readings", async () => {
    const result = await list(f.clerkA);
    expect(result.unknown).toContainEqual({ carId: oneReading.carId, plate: oneReading.plate, reason: "notEnoughReadings" });
    expect(result.due.some((car) => car.carId === oneReading.carId)).toBe(false);
  });

  it("freely typed work never counts as an oil change", async () => {
    const result = await list(f.clerkA);
    expect(result.unknown).toContainEqual({ carId: typedOnly.carId, plate: typedOnly.plate, reason: "noOilChange" });
  });

  it("carries no price and no person", async () => {
    const text = JSON.stringify(await list(f.salesA));
    expect(text).not.toMatch(/Satang|ผู้ขับ|chargedName/);
  });

  it("is not for the Mechanic or the Storekeeper", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      expect(can(who.role, "oilchange.view")).toBe(false);
      await expect(list(who)).rejects.toBeInstanceOf(AccessError);
    }
  });

  it("Sales makes an Appointment for the oil change from the list, and the list then shows it", async () => {
    const oil = await oilChangeRepairType(forStaff(f.actor(f.salesA)));
    expect(oil?.id).toBe(oilTypeId);
    const made = await makeAppointment(
      as(f.salesA),
      { carId: due.carId, day: addDaysInput(todayInput(NOW), 1), half: "MORNING", repairTypeId: oil!.id },
      noLine,
      NOW,
    );
    expect(made.ok).toBe(true);
    const row = (await list(f.salesA)).due.find((car) => car.carId === due.carId)!;
    expect(row.appointment).not.toBeNull();
    const stored = await prismaUnscoped.appointment.findFirstOrThrow({ where: { carId: due.carId } });
    expect(stored.work).toBe("ถ่ายน้ำมันเครื่อง");
    expect(stored.repairTypeId).toBe(oilTypeId);
  });
});

describe("which Repair Types are an oil change", () => {
  it("a Manager chooses them, and the rest stop counting", async () => {
    const db = forStaff(f.actor(f.manager));
    await setOilChangeTypes(db, [brakeTypeId]);
    const marked = await prismaUnscoped.repairType.findMany({
      where: { workshopId: f.workshopId, countsAsOilChange: true },
      select: { id: true },
    });
    expect(marked.map((type) => type.id)).toEqual([brakeTypeId]);
    await setOilChangeTypes(db, [oilTypeId]);
    expect(await oilChangeRepairType(db)).toEqual({ id: oilTypeId, name: "ถ่ายน้ำมันเครื่อง" });
  });

  it("nobody else may change them", async () => {
    for (const who of [f.clerkA, f.salesA]) {
      await expect(setOilChangeTypes(forStaff(f.actor(who)), [brakeTypeId])).rejects.toBeInstanceOf(AccessError);
    }
    expect(can("CLERK", "workshop.settings")).toBe(false);
  });
});
