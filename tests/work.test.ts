import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { prismaUnscoped } from "@/lib/db";
import { openVisit } from "@/lib/visits";
import { addWork, countWork, listRepairTypes, listWork, removeWork, updateWork, type Recorder } from "@/lib/work";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 15: the Mechanic records work on an open Visit. One test or more per
 * rule of the issue, through each person's own client. Everyone and every
 * Repair Type here is made up.
 */

const run = `wk-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let shock: { id: string };
let retired: { id: string };

const as = (who: Fixture["clerkA"]): Recorder => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A new car with an open Visit at the clerk's Branch. */
async function openAt(clerk: Fixture["clerkA"]) {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `9ทจ${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), {
    carId: car.id,
    mileage: "100000",
    symptom: "เบรกมีเสียง",
    chargedName: "ผู้รับผิดชอบ ทดสอบ",
  });
  if (!visit.ok) throw new Error(visit.error);
  return visit.id;
}

async function added(who: Fixture["clerkA"], visitId: string, input: Parameters<typeof addWork>[2]) {
  const result = await addWork(as(who), visitId, input);
  if (!result.ok) throw new Error(result.error);
  return result.id;
}

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
  const manager = forStaff(f.actor(f.manager));
  const brakes = await manager.repairGroup.create({ data: { workshopId: f.workshopId, name: "เบรก", position: 1 } });
  const suspension = await manager.repairGroup.create({
    data: { workshopId: f.workshopId, name: "ช่วงล่าง", position: 0 },
  });
  shock = await manager.repairType.create({
    data: { workshopId: f.workshopId, groupId: suspension.id, name: "เปลี่ยนโช้คอัพหน้า" },
  });
  await manager.repairType.create({ data: { workshopId: f.workshopId, groupId: brakes.id, name: "เปลี่ยนผ้าเบรกหน้า" } });
  retired = await manager.repairType.create({
    data: { workshopId: f.workshopId, groupId: brakes.id, name: "งานเลิกใช้", active: false },
  });
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("the Mechanic adds work by picking a Repair Type, or by typing", () => {
  it("picks a Repair Type, with a note, and the work records which Mechanic added it", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { repairTypeId: shock.id, note: "  ฝั่งซ้าย  " });
    const row = await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      repairTypeId: shock.id,
      title: "เปลี่ยนโช้คอัพหน้า",
      note: "ฝั่งซ้าย",
      addedByStaffId: f.mechanicA.id,
      addedByName: f.mechanicA.name,
      branchId: f.branchA.id,
    });
  });

  it("types freely when nothing fits: no Repair Type", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { text: "ขันน็อตล้อ   หน้าซ้าย" });
    const row = await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ repairTypeId: null, title: "ขันน็อตล้อ หน้าซ้าย", note: null });
  });

  it("refuses blank or overlong work, an overlong note, and a retired Repair Type", async () => {
    const visitId = await openAt(f.clerkA);
    const mechanic = as(f.mechanicA);
    expect(await addWork(mechanic, visitId, { text: "   " })).toEqual({ ok: false, error: "required" });
    expect(await addWork(mechanic, visitId, { text: "ก".repeat(121) })).toEqual({ ok: false, error: "workTooLong" });
    expect(await addWork(mechanic, visitId, { text: "ปะยาง", note: "ก".repeat(301) })).toEqual({
      ok: false,
      error: "noteTooLong",
    });
    expect(await addWork(mechanic, visitId, { repairTypeId: retired.id })).toEqual({ ok: false, error: "notFound" });
  });

  it("offers only Repair Types still in use, grouped in the list's order", async () => {
    const options = await listRepairTypes(forStaff(f.actor(f.mechanicA)));
    expect(options.map((option) => [option.group, option.name])).toEqual([
      ["ช่วงล่าง", "เปลี่ยนโช้คอัพหน้า"],
      ["เบรก", "เปลี่ยนผ้าเบรกหน้า"],
    ]);
  });
});

describe("the Mechanic edits and removes a piece of work on an open Visit in their own Branch", () => {
  it("edits their own work, which keeps who added it", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { repairTypeId: shock.id });
    expect(await updateWork(as(f.mechanicA), id, { text: "เปลี่ยนโช้คอัพหลัง", note: "ของซ่อมสภาพ" })).toEqual({
      ok: true,
    });
    const row = await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ repairTypeId: null, title: "เปลี่ยนโช้คอัพหลัง", note: "ของซ่อมสภาพ", addedByStaffId: f.mechanicA.id });
  });

  it("a note change keeps the name the work was recorded under, even after the type is renamed or retired", async () => {
    const manager = forStaff(f.actor(f.manager));
    const group = await manager.repairGroup.create({ data: { workshopId: f.workshopId, name: "ยาง" } });
    const type = await manager.repairType.create({ data: { workshopId: f.workshopId, groupId: group.id, name: "ปะยางเดิม" } });
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { repairTypeId: type.id });
    await manager.repairType.update({ where: { id: type.id }, data: { name: "ปะยางใหม่", active: false } });
    expect(await updateWork(as(f.mechanicA), id, { repairTypeId: type.id, note: "ล้อหลัง" })).toEqual({ ok: true });
    const row = await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ repairTypeId: type.id, title: "ปะยางเดิม", note: "ล้อหลัง" });
    // Picking it anew is still refused: it is retired.
    const other = await added(f.mechanicA, visitId, { text: "x" });
    expect(await updateWork(as(f.mechanicA), other, { repairTypeId: type.id })).toEqual({ ok: false, error: "notFound" });
  });

  it("removes their own work", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { text: "ปะยาง" });
    expect(await removeWork(as(f.mechanicA), id)).toEqual({ ok: true });
    expect(await prismaUnscoped.workItem.findUnique({ where: { id } })).toBeNull();
  });

  it("cannot change or remove another person's work; the Clerk can", async () => {
    const other = await prismaUnscoped.staff.create({
      data: { workshopId: f.workshopId, branchId: f.branchA.id, name: `${run} mechanicA2`, role: "MECHANIC" },
    });
    const otherMechanic: Recorder = { ...f.actor(f.mechanicA), staffId: other.id, name: other.name };
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { text: "ปะยาง" });
    expect(await updateWork(otherMechanic, id, { text: "ปะยาง 2 เส้น" })).toEqual({ ok: false, error: "notYours" });
    expect(await removeWork(otherMechanic, id)).toEqual({ ok: false, error: "notYours" });
    expect(await updateWork(as(f.clerkA), id, { text: "ปะยาง 2 เส้น" })).toEqual({ ok: true });
  });

  it("reaches no Visit of another Branch", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { text: "ปะยาง" });
    expect(await addWork(as(f.mechanicB), visitId, { text: "ปะยาง" })).toEqual({ ok: false, error: "notFound" });
    expect(await updateWork(as(f.mechanicB), id, { text: "x" })).toEqual({ ok: false, error: "notFound" });
    expect(await listWork(forStaff(f.actor(f.mechanicB)), visitId)).toEqual([]);
    // A Manager records at any Branch, and the work takes the Visit's Branch.
    const byManager = await added(f.manager, visitId, { text: "ตรวจเช็ก" });
    expect((await prismaUnscoped.workItem.findUniqueOrThrow({ where: { id: byManager } })).branchId).toBe(f.branchA.id);
  });

  it("changes nothing once the Visit is closed", async () => {
    const visitId = await openAt(f.clerkA);
    const id = await added(f.mechanicA, visitId, { text: "ปะยาง" });
    await prismaUnscoped.visit.update({ where: { id: visitId }, data: { closedAt: new Date() } });
    expect(await addWork(as(f.mechanicA), visitId, { text: "x" })).toEqual({ ok: false, error: "visitClosed" });
    expect(await updateWork(as(f.mechanicA), id, { text: "x" })).toEqual({ ok: false, error: "visitClosed" });
    expect(await removeWork(as(f.mechanicA), id)).toEqual({ ok: false, error: "visitClosed" });
  });

  it("is for the Mechanic and the counter only", async () => {
    const visitId = await openAt(f.clerkA);
    await expect(addWork(as(f.storekeeperA), visitId, { text: "x" })).rejects.toThrow(AccessError);
    await expect(addWork(as(f.salesA), visitId, { text: "x" })).rejects.toThrow(AccessError);
  });
});

describe("the Clerk sees that work on the Visit with the Mechanic's name", () => {
  it("lists the Visit's work oldest first, with its Repair Group and who added it", async () => {
    const visitId = await openAt(f.clerkA);
    await added(f.mechanicA, visitId, { repairTypeId: shock.id });
    await added(f.mechanicA, visitId, { text: "ขันน็อตล้อ" });
    const work = await listWork(forStaff(f.actor(f.clerkA)), visitId);
    expect(work.map((row) => [row.title, row.repairType?.group.name ?? null, row.addedByName])).toEqual([
      ["เปลี่ยนโช้คอัพหน้า", "ช่วงล่าง", f.mechanicA.name],
      ["ขันน็อตล้อ", null, f.mechanicA.name],
    ]);
    expect((await countWork(forStaff(f.actor(f.mechanicA)), [visitId])).get(visitId)).toBe(2);
    // The Storekeeper reads it, for Parts Requisitions; Sales does not.
    expect(await listWork(forStaff(f.actor(f.storekeeperA)), visitId)).toHaveLength(2);
    await expect(listWork(forStaff(f.actor(f.salesA)), visitId)).rejects.toThrow(AccessError);
  });
});
