import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abandonedCars, clearFlag, flagAbandoned, NOTE_MAX, openFlag, type Flagger } from "@/lib/abandoned-cars";
import { AccessError, forStaff } from "@/lib/access";
import { changeContractHolder, createCar, createCooperative } from "@/lib/cars";
import { parseDateInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { can } from "@/lib/permissions";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 33, as the founder ruled it on 2026-12-08: our product only flags
 * an abandoned car to the office. Staff mark that a driver seems to have
 * left a car, the Manager sees those cars in a list, and the contract record
 * never changes. One test or more per rule. Everyone and every car here is
 * made up.
 */

const run = `ab-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;

const as = (who: Fixture["clerkA"]): Flagger => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A car with a Contract Holder since 2026-01-05, and its id. */
async function car() {
  const clerk = forStaff(f.actor(f.clerkA));
  const made = await createCar(clerk, f.workshopId, { plate: `8กข${1000 + ++plates}`, cooperativeId: coopId });
  if (!made.ok) throw new Error(made.error);
  const holder = await changeContractHolder(clerk, f.workshopId, made.id, { name: "ผู้ถือสัญญา ทดสอบ" }, parseDateInput("2026-01-05"));
  if (!holder.ok) throw new Error(holder.error);
  return made.id;
}

/** Everything about a car's contract, to compare before and after. */
async function contractRecord(carId: string) {
  // One after another: the local dev database mixes up simultaneous queries.
  const carRow = await prismaUnscoped.car.findUniqueOrThrow({ where: { id: carId } });
  const periods = await prismaUnscoped.contractPeriod.findMany({ where: { carId }, orderBy: { id: "asc" } });
  const regulars = await prismaUnscoped.regularDriver.findMany({ where: { carId }, orderBy: { id: "asc" } });
  return { carRow, periods, regulars };
}

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("staff can mark that a driver seems to have left a car", () => {
  it("the counter flags it, at any Branch, with or without a note", async () => {
    const carA = await car();
    const byClerk = await flagAbandoned(as(f.clerkA), carA, { note: "  จอดทิ้งไว้ตั้งแต่วันจันทร์ โทรไม่ติด  " });
    expect(byClerk.ok).toBe(true);
    const seen = await openFlag(f.actor(f.clerkA), carA);
    expect(seen?.note).toBe("จอดทิ้งไว้ตั้งแต่วันจันทร์ โทรไม่ติด");
    expect(seen?.flaggedByName).toBe(f.clerkA.name);

    // A car is Workshop-wide: a Clerk of the other Branch, and the Manager, flag too.
    expect((await flagAbandoned(as(f.clerkB), await car())).ok).toBe(true);
    const byManager = await flagAbandoned(as(f.manager), await car(), { note: "   " });
    expect(byManager.ok).toBe(true);
    if (byManager.ok) {
      const row = await prismaUnscoped.abandonedCarFlag.findUniqueOrThrow({ where: { id: byManager.id } });
      expect(row.note).toBeNull();
    }
  });

  it("the Tablet roles and Sales cannot flag a car or see a flag", async () => {
    const carId = await car();
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      expect(can(who.role, "car.flagAbandoned"), who.role).toBe(false);
      await expect(flagAbandoned(as(who), carId), who.role).rejects.toThrow(AccessError);
      expect(await openFlag(f.actor(who), carId), who.role).toBeNull();
    }
  });

  it("a car carries one flag at a time", async () => {
    const carId = await car();
    expect((await flagAbandoned(as(f.clerkA), carId)).ok).toBe(true);
    expect(await flagAbandoned(as(f.clerkB), carId)).toEqual({ ok: false, error: "alreadyFlagged" });
    await expect(
      prismaUnscoped.abandonedCarFlag.create({
        data: { workshopId: f.workshopId, carId, flaggedByStaffId: f.clerkA.id, flaggedByName: "x" },
      }),
    ).rejects.toThrow();
  });

  it("refuses a note that is too long, and a car that is not there", async () => {
    const carId = await car();
    expect(await flagAbandoned(as(f.clerkA), carId, { note: "ก".repeat(NOTE_MAX + 1) })).toEqual({
      ok: false,
      error: "noteTooLong",
    });
    expect(await flagAbandoned(as(f.clerkA), "no-such-car")).toEqual({ ok: false, error: "notFound" });
    expect(await openFlag(f.actor(f.clerkA), carId)).toBeNull();
  });
});

describe("the Manager sees those cars in a list", () => {
  it("lists each flagged car with its Cooperative, its Contract Holder in the records and the note", async () => {
    const carId = await car();
    const flagged = await flagAbandoned(as(f.clerkA), carId, { note: "กุญแจฝากไว้ที่เคาน์เตอร์" });
    if (!flagged.ok) throw new Error(flagged.error);
    const row = (await abandonedCars(f.actor(f.manager))).find((r) => r.id === flagged.id);
    expect(row).toMatchObject({
      carId,
      cooperativeName: "สหกรณ์ทดสอบ",
      contractHolderName: "ผู้ถือสัญญา ทดสอบ",
      note: "กุญแจฝากไว้ที่เคาน์เตอร์",
      flaggedByName: f.clerkA.name,
    });
  });

  it("only the Manager lists or clears flags", async () => {
    for (const who of [f.clerkA, f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(abandonedCars(f.actor(who)), who.role).rejects.toThrow(AccessError);
      await expect(clearFlag(as(who), "any"), who.role).rejects.toThrow(AccessError);
    }
  });

  it("a cleared flag leaves the list, clearing twice changes nothing, and the car can be flagged again", async () => {
    const carId = await car();
    const flagged = await flagAbandoned(as(f.clerkA), carId);
    if (!flagged.ok) throw new Error(flagged.error);
    expect(await clearFlag(as(f.manager), flagged.id)).toEqual({ ok: true });
    const cleared = await prismaUnscoped.abandonedCarFlag.findUniqueOrThrow({ where: { id: flagged.id } });
    expect(cleared.clearedByName).toBe(f.manager.name);
    expect(await clearFlag(as(f.manager), flagged.id)).toEqual({ ok: true });
    expect((await prismaUnscoped.abandonedCarFlag.findUniqueOrThrow({ where: { id: flagged.id } })).clearedAt).toEqual(
      cleared.clearedAt,
    );
    expect((await abandonedCars(f.actor(f.manager))).map((r) => r.id)).not.toContain(flagged.id);
    expect(await openFlag(f.actor(f.clerkA), carId)).toBeNull();
    expect((await flagAbandoned(as(f.clerkA), carId)).ok).toBe(true);
    expect(await clearFlag(as(f.manager), "no-such-flag")).toEqual({ ok: false, error: "notFound" });
  });
});

describe("we never change the contract record", () => {
  it("flagging and clearing leave the car, its Contract Holder and its regular Drivers as they were", async () => {
    const carId = await car();
    const before = await contractRecord(carId);
    const flagged = await flagAbandoned(as(f.clerkA), carId, { note: "คนขับหายไป" });
    if (!flagged.ok) throw new Error(flagged.error);
    expect(await contractRecord(carId)).toEqual(before);
    await clearFlag(as(f.manager), flagged.id);
    expect(await contractRecord(carId)).toEqual(before);
  });
});
