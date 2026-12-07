import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { changeContractHolder, createCar, createCooperative, findCars } from "@/lib/cars";
import { parseDateInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { listOpenVisits, openVisit, openVisitsOfCars, parseMileage, visitsOfCar, type Opener } from "@/lib/visits";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 14: the Clerk opens a Visit by plate. One test per rule of the
 * issue, through each person's own client. Everyone here is made up.
 *
 * Each test makes its own car: a car has at most one open Visit.
 */

const run = `vi-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;

const opener = (who: Fixture["clerkA"]): Opener => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A new car, optionally with a Contract Holder. */
async function car(holder?: string) {
  const clerk = forStaff(f.actor(f.clerkA));
  const created = await createCar(clerk, f.workshopId, { plate: `9ทด${1000 + ++plates}`, cooperativeId: coopId });
  if (!created.ok) throw new Error(created.error);
  if (holder) {
    const changed = await changeContractHolder(clerk, f.workshopId, created.id, { name: holder }, parseDateInput("2026-01-01"));
    if (!changed.ok) throw new Error(changed.error);
  }
  return created;
}

const basics = { mileage: "100,000", symptom: "เบรกมีเสียง" };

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

describe("typing a plate shows the car, its Cooperative, its Contract Holder and its last few Visits", () => {
  it("lists the last Visits at every Branch, newest first", async () => {
    const c = await car("เจ้าของสัญญา ทดสอบ");
    const first = await openVisit(opener(f.clerkB), { carId: c.id, ...basics, mileage: "90000" });
    if (!first.ok) throw new Error(first.error);
    await prismaUnscoped.visit.update({ where: { id: first.id }, data: { closedAt: new Date() } });
    const second = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, mileage: "95000" });
    if (!second.ok) throw new Error(second.error);

    const history = await visitsOfCar(f.workshopId, c.id);
    expect(history.recent.map((v) => [v.number, v.branch.name])).toEqual([
      [second.number, "สาขา A"],
      [first.number, "สาขา B"],
    ]);
    expect(history.open?.id).toBe(second.id);
    expect(history.lastMileageKm).toBe(95000);

    const [found] = await findCars(forStaff(f.actor(f.clerkA)), c.plate);
    expect(found).toMatchObject({ cooperative: { name: "สหกรณ์ทดสอบ" }, contract: { driver: { name: "เจ้าของสัญญา ทดสอบ" } } });
    // Clerk B's counter knows the car is in Branch A.
    expect((await openVisitsOfCars(f.workshopId, [c.id])).get(c.id)).toEqual({
      id: second.id,
      number: second.number,
      branchId: f.branchA.id,
      branchName: "สาขา A",
    });
  });
});

describe("the Clerk confirms or corrects the Contract Holder", () => {
  it("confirmed: the Visit charges the car's Contract Holder, and no Contract Mismatch", async () => {
    const c = await car("ตรงสัญญา ทดสอบ");
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics });
    if (!opened.ok) throw new Error(opened.error);
    const visit = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id }, include: { mismatch: true } });
    expect(visit.chargedName).toBe("ตรงสัญญา ทดสอบ");
    expect(visit.chargedDriverId).not.toBeNull();
    expect(visit.mismatch).toBeNull();
  });

  it("corrected: charges this one Visit, raises a Contract Mismatch, and leaves the car's Contract Holder alone", async () => {
    const c = await car("ในระบบ ทดสอบ");
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, chargedName: "  คนที่มาจริง   ทดสอบ " });
    if (!opened.ok) throw new Error(opened.error);
    const visit = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id }, include: { mismatch: true } });
    expect(visit.chargedName).toBe("คนที่มาจริง ทดสอบ");
    expect(visit.chargedDriverId).toBeNull();
    expect(visit.mismatch).toMatchObject({
      branchId: f.branchA.id,
      recordedName: "ในระบบ ทดสอบ",
      chargedName: "คนที่มาจริง ทดสอบ",
      settledAt: null,
    });
    const [found] = await findCars(forStaff(f.actor(f.clerkA)), c.plate);
    expect(found?.contract?.driver.name).toBe("ในระบบ ทดสอบ");
  });

  it("typing the recorded Contract Holder's own name is a confirmation, not a mismatch", async () => {
    const c = await car("ชื่อเดิม ทดสอบ");
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, chargedName: "ชื่อเดิม ทดสอบ" });
    if (!opened.ok) throw new Error(opened.error);
    expect(await prismaUnscoped.contractMismatch.count({ where: { visitId: opened.id } })).toBe(0);
  });

  it("a car with no Contract Holder needs a name, and that name is a mismatch for the office", async () => {
    const c = await car();
    expect(await openVisit(opener(f.clerkA), { carId: c.id, ...basics })).toEqual({ ok: false, error: "chargedNameRequired" });
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, chargedName: "ไม่มีในสัญญา ทดสอบ" });
    if (!opened.ok) throw new Error(opened.error);
    const mismatch = await prismaUnscoped.contractMismatch.findFirstOrThrow({ where: { visitId: opened.id } });
    expect(mismatch).toMatchObject({ recordedDriverId: null, recordedName: null, chargedName: "ไม่มีในสัญญา ทดสอบ" });
  });
});

describe("mileage is required, unless the Clerk records why it could not be read", () => {
  it("a Visit with neither mileage nor a reason is rejected", async () => {
    const c = await car("ไมล์ ทดสอบ");
    for (const mileage of [undefined, "", "   "]) {
      expect(await openVisit(opener(f.clerkA), { carId: c.id, symptom: "x", mileage })).toEqual({
        ok: false,
        error: "mileageRequired",
      });
    }
    expect(await openVisit(opener(f.clerkA), { carId: c.id, symptom: "x", mileage: "12.5 km" })).toEqual({
      ok: false,
      error: "invalidMileage",
    });
    expect(await openVisit(opener(f.clerkA), { carId: c.id, symptom: "x", missingReason: "BROKEN" })).toEqual({
      ok: false,
      error: "mileageRequired",
    });
    expect(await prismaUnscoped.visit.count({ where: { carId: c.id } })).toBe(0);
  });

  it("a reason instead of mileage is accepted, and the mileage typed beside it is ignored", async () => {
    const c = await car("ไม่มีไมล์ ทดสอบ");
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, symptom: "x", mileage: "5", missingReason: "DISPLAY_BROKEN" });
    if (!opened.ok) throw new Error(opened.error);
    const visit = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } });
    expect(visit).toMatchObject({ mileageKm: null, mileageMissingReason: "DISPLAY_BROKEN" });
  });

  it("the database holds it too: exactly one of mileage and reason", async () => {
    const c = await car("ฐานข้อมูล ทดสอบ");
    const row = {
      workshopId: f.workshopId,
      branchId: f.branchA.id,
      carId: c.id,
      openedByStaffId: f.clerkA.id,
      openedByName: "x",
      symptom: "x",
      chargedName: "x",
    };
    await expect(prismaUnscoped.visit.create({ data: { ...row, number: 900001 } })).rejects.toThrow();
    await expect(
      prismaUnscoped.visit.create({ data: { ...row, number: 900002, mileageKm: 1, mileageMissingReason: "OTHER" } }),
    ).rejects.toThrow();
  });

  it("reads mileage as people type it", () => {
    expect(parseMileage("612,480")).toBe(612480);
    expect(parseMileage(" 612 480 ")).toBe(612480);
    expect(parseMileage("-5")).toBeNull();
    expect(parseMileage("99999999")).toBeNull();
  });
});

describe("a mileage below the car's last reading asks the Clerk to check, and does not block", () => {
  it("warns with the last reading, then opens once the Clerk confirms", async () => {
    const c = await car("ไมล์ต่ำ ทดสอบ");
    const first = await openVisit(opener(f.clerkB), { carId: c.id, ...basics, mileage: "200000" });
    if (!first.ok) throw new Error(first.error);
    await prismaUnscoped.visit.update({ where: { id: first.id }, data: { closedAt: new Date() } });

    // The last reading was taken at another Branch: it still counts.
    expect(await openVisit(opener(f.clerkA), { carId: c.id, ...basics, mileage: "190000" })).toEqual({
      ok: false,
      error: "mileageBelowLast",
      lastMileageKm: 200000,
    });
    expect(await prismaUnscoped.visit.count({ where: { carId: c.id, closedAt: null } })).toBe(0);
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, mileage: "190000", confirmLowMileage: true });
    expect(opened.ok).toBe(true);
  });
});

describe("the Clerk types the symptom and, optionally, who brought the car in", () => {
  it("the symptom is required; who brought it is kept when given", async () => {
    const c = await car("อาการ ทดสอบ");
    expect(await openVisit(opener(f.clerkA), { carId: c.id, mileage: "1", symptom: "   " })).toEqual({
      ok: false,
      error: "symptomRequired",
    });
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, mileage: "1", symptom: " ยางรั่ว ", broughtBy: " เพื่อน ทดสอบ " });
    if (!opened.ok) throw new Error(opened.error);
    expect(await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } })).toMatchObject({
      symptom: "ยางรั่ว",
      broughtByName: "เพื่อน ทดสอบ",
      openedByStaffId: f.clerkA.id,
      openedByName: f.clerkA.name,
    });
  });
});

describe("the Visit belongs to the Clerk's Branch", () => {
  it("whatever Branch the form names", async () => {
    const c = await car("สาขา ทดสอบ");
    const opened = await openVisit(opener(f.clerkA), { carId: c.id, ...basics, branchId: f.branchB.id });
    if (!opened.ok) throw new Error(opened.error);
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } })).branchId).toBe(f.branchA.id);
  });

  it("a Manager names the Branch", async () => {
    const c = await car("ผู้จัดการ ทดสอบ");
    expect(await openVisit(opener(f.manager), { carId: c.id, ...basics })).toEqual({ ok: false, error: "branchRequired" });
    const opened = await openVisit(opener(f.manager), { carId: c.id, ...basics, branchId: f.branchB.id });
    if (!opened.ok) throw new Error(opened.error);
    expect((await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } })).branchId).toBe(f.branchB.id);
  });

  it("only the counter opens a Visit", async () => {
    const c = await car("ช่าง ทดสอบ");
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(openVisit(opener(who), { carId: c.id, ...basics }), who.role).rejects.toThrow(AccessError);
    }
  });

  it("a car already in the workshop, at any Branch, cannot be opened again", async () => {
    const c = await car("ซ้ำ ทดสอบ");
    expect((await openVisit(opener(f.clerkB), { carId: c.id, ...basics })).ok).toBe(true);
    expect(await openVisit(opener(f.clerkA), { carId: c.id, ...basics })).toEqual({ ok: false, error: "alreadyOpen" });
  });

  it("numbers are per Workshop and never repeat", async () => {
    const numbers = await prismaUnscoped.visit.findMany({ where: { workshopId: f.workshopId }, select: { number: true } });
    const values = numbers.map((n) => n.number).filter((n) => n < 900000);
    expect(new Set(values).size).toBe(values.length);
    expect(Math.min(...values)).toBe(1001);
  });
});

describe("the open Visits list is the list of cars now in that Branch", () => {
  it("shows only the Branch's open Visits; a Manager sees every Branch", async () => {
    const inA = await car("รายการ A ทดสอบ");
    const inB = await car("รายการ B ทดสอบ");
    const closedOne = await car("ปิดแล้ว ทดสอบ");
    const a = await openVisit(opener(f.clerkA), { carId: inA.id, ...basics });
    const b = await openVisit(opener(f.clerkB), { carId: inB.id, ...basics });
    const closed = await openVisit(opener(f.clerkA), { carId: closedOne.id, ...basics });
    if (!a.ok || !b.ok || !closed.ok) throw new Error("open");
    await prismaUnscoped.visit.update({ where: { id: closed.id }, data: { closedAt: new Date() } });

    const listA = await listOpenVisits(forStaff(f.actor(f.clerkA)));
    const ids = listA.map((v) => v.id);
    expect(ids).toContain(a.id);
    expect(ids).not.toContain(b.id);
    expect(ids).not.toContain(closed.id);
    expect(listA.find((v) => v.id === a.id)).toMatchObject({ branchName: "สาขา A", car: { plate: inA.plate } });

    const all = (await listOpenVisits(forStaff(f.actor(f.manager)))).map((v) => v.id);
    expect(all).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(all).not.toContain(closed.id);

    // A Mechanic of Branch A sees the same cars as its counter (issue 15).
    const mechanic = (await listOpenVisits(forStaff(f.actor(f.mechanicA)))).map((v) => v.id);
    expect(mechanic.sort()).toEqual(ids.sort());
  });
});
