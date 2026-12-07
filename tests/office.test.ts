import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { changeContractHolder, createCar, createCooperative } from "@/lib/cars";
import { closeVisit, closeWithoutRepair, setWorkPayer, setWorkPrice, type Closer } from "@/lib/closing";
import { formatDateDigits, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { changedPrices, exportRange, officeVisits, openMismatches, settleMismatch } from "@/lib/office";
import { OFFICE_FILE_COLUMNS, officeFile, officeRows } from "@/lib/office-file";
import { can } from "@/lib/permissions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { crc32 } from "@/lib/xlsx";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 27: the Manager's lists and the office file. One test or more per
 * rule and per "Done when" line. Everyone, every car and every price here
 * is made up.
 */

const run = `of-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
/** The Contract Holder pays, suggested at ฿1,200. */
let brakeJob: string;
/** The Cooperative pays, suggested at ฿800. */
let oilChange: string;
const today = todayInput();

const as = (who: Fixture["clerkA"]): Closer => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A car, a Visit opened at `clerk`'s Branch charging `chargedName`, and its id. */
async function openCar(clerk: Fixture["clerkA"], chargedName = "ผู้ถือสัญญา ทดสอบ") {
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, {
    plate: `7กม${1000 + ++plates}`,
    cooperativeId: coopId,
  });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(clerk), { carId: car.id, mileage: "50000", symptom: "เบรกมีเสียง", chargedName });
  if (!visit.ok) throw new Error(visit.error);
  return { carId: car.id, visitId: visit.id };
}

async function work(clerk: Fixture["clerkA"], visitId: string, repairTypeId: string) {
  const added = await addWork(as(clerk), visitId, { repairTypeId });
  if (!added.ok) throw new Error(added.error);
  return added.id;
}

async function closed(clerk: Fixture["clerkA"], jobs: string[], chargedName?: string) {
  const { visitId } = await openCar(clerk, chargedName);
  for (const job of jobs) await work(clerk, visitId, job);
  const result = await closeVisit(as(clerk), visitId);
  if (!result.ok) throw new Error(result.error);
  return visitId;
}

/** The text of one file inside a stored zip. */
function unzipText(zip: Uint8Array, name: string): string {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const fileName = new TextDecoder().decode(zip.subarray(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    const raw = zip.subarray(start, start + size);
    if (fileName === name) {
      const data = method === 0 ? raw : inflateRawSync(raw);
      expect(crc32(data), `${name} checksum`).toBe(crc);
      return new TextDecoder().decode(data);
    }
    at = start + size;
  }
  throw new Error(`${name} is not in the zip`);
}

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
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

describe("a Clerk cannot see these lists or the export", () => {
  it("only the Manager holds the permissions", () => {
    for (const role of ["CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const) {
      expect(can(role, "office.lists"), role).toBe(false);
      expect(can(role, "office.export"), role).toBe(false);
    }
    expect(can("MANAGER", "office.lists")).toBe(true);
    expect(can("MANAGER", "office.export")).toBe(true);
  });

  it("every list, the settling and the export refuse a Clerk", async () => {
    const clerk = f.actor(f.clerkA);
    await expect(openMismatches(clerk)).rejects.toThrow(AccessError);
    await expect(changedPrices(clerk)).rejects.toThrow(AccessError);
    await expect(officeVisits(clerk, today, today)).rejects.toThrow(AccessError);
    await expect(settleMismatch(clerk, "any")).rejects.toThrow(AccessError);
  });

  it("the data layer refuses a Clerk a Contract Mismatch, read or write, though she raised it", async () => {
    const { visitId } = await openCar(f.clerkA, "คนอื่น ไม่ใช่ผู้ถือสัญญา");
    const mismatch = await prismaUnscoped.contractMismatch.findUniqueOrThrow({
      where: { workshopId_visitId: { workshopId: f.workshopId, visitId } },
    });
    const clerk = forStaff(f.actor(f.clerkA));
    await expect(clerk.contractMismatch.findMany({})).rejects.toThrow(AccessError);
    await expect(clerk.contractMismatch.count({})).rejects.toThrow(AccessError);
    await expect(
      clerk.contractMismatch.update({ where: { id: mismatch.id }, data: { settledAt: new Date() } }),
    ).rejects.toThrow(AccessError);
    await expect(
      clerk.contractMismatch.updateMany({ where: { id: mismatch.id }, data: { settledAt: new Date() } }),
    ).rejects.toThrow(AccessError);
    const after = await prismaUnscoped.contractMismatch.findUniqueOrThrow({ where: { id: mismatch.id } });
    expect(after.settledAt).toBeNull();
  });
});

describe("Contract Mismatches to settle", () => {
  it("a Visit charged to someone else is listed, from every Branch, with both names", async () => {
    const atA = await openCar(f.clerkA, "นาย ก. ทดสอบ");
    const atB = await openCar(f.clerkB, "นาย ข. ทดสอบ");
    const listed = await openMismatches(f.actor(f.manager));
    const a = listed.find((row) => row.visit.id === atA.visitId);
    const b = listed.find((row) => row.visit.id === atB.visitId);
    expect(a).toMatchObject({ chargedName: "นาย ก. ทดสอบ", recordedName: null, branch: { name: "สาขา A" } });
    expect(b).toMatchObject({ chargedName: "นาย ข. ทดสอบ", branch: { name: "สาขา B" } });
    expect(a!.car.plate).toMatch(/^7กม/);
  });

  /** A car with a recorded Contract Holder. */
  async function heldCar(holder: string) {
    const clerk = forStaff(f.actor(f.clerkA));
    const car = await createCar(clerk, f.workshopId, { plate: `7กม${1000 + ++plates}`, cooperativeId: coopId });
    if (!car.ok) throw new Error(car.error);
    const held = await changeContractHolder(clerk, f.workshopId, car.id, { name: holder }, new Date("2026-01-01"));
    if (!held.ok) throw new Error(held.error);
    return car.id;
  }

  it("names the Contract Holder in the records beside the one the counter charged", async () => {
    const carId = await heldCar("ผู้ถือสัญญา ในระบบ");
    const visit = await openVisit(as(f.clerkA), { carId, mileage: "1", symptom: "x", chargedName: "คนขับ จริง" });
    if (!visit.ok) throw new Error(visit.error);
    const row = (await openMismatches(f.actor(f.manager))).find((m) => m.visit.id === visit.id);
    expect(row).toMatchObject({ recordedName: "ผู้ถือสัญญา ในระบบ", chargedName: "คนขับ จริง" });
  });

  it("a Visit charged to the car's Contract Holder raises none", async () => {
    const before = (await openMismatches(f.actor(f.manager))).length;
    const carId = await heldCar("ผู้ถือสัญญา ตรงกัน");
    const visit = await openVisit(as(f.clerkA), { carId, mileage: "1", symptom: "x" });
    expect(visit.ok).toBe(true);
    expect(await openMismatches(f.actor(f.manager))).toHaveLength(before);
  });

  it("a settled one leaves the list, and the Visit keeps the name it charged", async () => {
    const { visitId } = await openCar(f.clerkA, "คนที่จะ จัดการแล้ว");
    const manager = f.actor(f.manager);
    const row = (await openMismatches(manager)).find((m) => m.visit.id === visitId)!;
    expect(await settleMismatch(manager, row.id)).toEqual({ ok: true });
    expect((await openMismatches(manager)).map((m) => m.id)).not.toContain(row.id);
    const settled = await prismaUnscoped.contractMismatch.findUniqueOrThrow({ where: { id: row.id } });
    expect(settled.settledAt).toBeInstanceOf(Date);
    // Settling twice changes nothing.
    expect(await settleMismatch(manager, row.id)).toEqual({ ok: true });
    expect((await prismaUnscoped.contractMismatch.findUniqueOrThrow({ where: { id: row.id } })).settledAt).toEqual(
      settled.settledAt,
    );
    const visit = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: visitId } });
    expect(visit.chargedName).toBe("คนที่จะ จัดการแล้ว");
  });

  it("settling an unknown one is not found", async () => {
    expect(await settleMismatch(f.actor(f.manager), "no-such-mismatch")).toEqual({ ok: false, error: "notFound" });
  });
});

describe("changed prices", () => {
  it("lists who changed each price and from what amount, newest first", async () => {
    const { visitId } = await openCar(f.clerkA);
    const job = await work(f.clerkA, visitId, brakeJob);
    expect(await setWorkPrice(as(f.clerkA), job, "1,350.50")).toEqual({ ok: true });
    const other = await openCar(f.clerkB);
    const jobB = await work(f.clerkB, other.visitId, brakeJob);
    expect(await setWorkPrice(as(f.clerkB), jobB, "1000")).toEqual({ ok: true });
    expect(await setWorkPrice(as(f.clerkB), jobB, "1100")).toEqual({ ok: true });

    const listed = await changedPrices(f.actor(f.manager));
    const a = listed.find((row) => row.id === job);
    const b = listed.find((row) => row.id === jobB);
    expect(a).toMatchObject({
      title: "เปลี่ยนผ้าเบรกหน้า",
      byName: f.clerkA.name,
      fromSatang: 120_000,
      toSatang: 135_050,
      branchName: "สาขา A",
      visitId,
    });
    // The last change: from the earlier price, by Branch B's Clerk.
    expect(b).toMatchObject({ byName: f.clerkB.name, fromSatang: 100_000, toSatang: 110_000, branchName: "สาขา B" });
    expect(listed.indexOf(b!)).toBeLessThan(listed.indexOf(a!));
  });

  it("taking the suggested price is not a change", async () => {
    const { visitId } = await openCar(f.clerkA);
    const job = await work(f.clerkA, visitId, brakeJob);
    expect(await setWorkPrice(as(f.clerkA), job, "1200")).toEqual({ ok: true });
    expect((await changedPrices(f.actor(f.manager))).map((row) => row.id)).not.toContain(job);
  });
});

describe("the office file", () => {
  let owed: string;
  let coopOnly: string;
  let mixed: string;
  let noRepair: string;
  let stillOpen: string;
  let atB: string;

  beforeAll(async () => {
    owed = await closed(f.clerkA, [brakeJob], "ผู้ถือสัญญา คันที่หนึ่ง");
    coopOnly = await closed(f.clerkA, [oilChange], "ผู้ถือสัญญา สหกรณ์จ่าย");
    // Brake job for the Contract Holder, oil change for the Cooperative, and
    // one more brake job the Clerk moved onto the Cooperative.
    const opened = await openCar(f.clerkA, "ผู้ถือสัญญา งานผสม");
    mixed = opened.visitId;
    await work(f.clerkA, mixed, brakeJob);
    await work(f.clerkA, mixed, oilChange);
    const moved = await work(f.clerkA, mixed, brakeJob);
    expect(await setWorkPayer(as(f.clerkA), moved, "COOPERATIVE")).toEqual({ ok: true });
    expect(await closeVisit(as(f.clerkA), mixed)).toEqual({ ok: true });
    noRepair = (await openCar(f.clerkA)).visitId;
    expect(await closeWithoutRepair(as(f.clerkA), noRepair, "ลูกค้าไม่ซ่อม")).toEqual({ ok: true });
    stillOpen = (await openCar(f.clerkA)).visitId;
    await work(f.clerkA, stillOpen, brakeJob);
    atB = await closed(f.clerkB, [brakeJob], "ผู้ถือสัญญา สาขา B");
  });

  it("holds each Visit's charged name and the Contract Holder's total, from every Branch", async () => {
    const rows = (await officeVisits(f.actor(f.manager), today, today))!;
    expect(rows.find((row) => row.id === owed)).toMatchObject({ chargedName: "ผู้ถือสัญญา คันที่หนึ่ง", owedSatang: 120_000 });
    expect(rows.find((row) => row.id === atB)).toMatchObject({
      chargedName: "ผู้ถือสัญญา สาขา B",
      owedSatang: 120_000,
      branchName: "สาขา B",
    });
  });

  it("leaves Cooperative-paid work out of a Visit's total", async () => {
    const rows = (await officeVisits(f.actor(f.manager), today, today))!;
    expect(rows.find((row) => row.id === mixed)).toMatchObject({ chargedName: "ผู้ถือสัญญา งานผสม", owedSatang: 120_000 });
  });

  it("does not export a Visit with only Cooperative-paid work, nor one with nothing to pay", async () => {
    const ids = (await officeVisits(f.actor(f.manager), today, today))!.map((row) => row.id);
    expect(ids).not.toContain(coopOnly);
    expect(ids).not.toContain(noRepair);
    expect(ids).not.toContain(stillOpen);
    expect(await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: coopOnly } })).toMatchObject({ totalSatang: 0 });
  });

  it("covers only the Visits closed in the date range", async () => {
    expect(await officeVisits(f.actor(f.manager), "2020-01-01", "2020-01-31")).toEqual([]);
    const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
    const ids = (await officeVisits(f.actor(f.manager), weekAgo, today))!.map((row) => row.id);
    expect(ids).toContain(owed);
    // A range that ends the day before misses it.
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    expect((await officeVisits(f.actor(f.manager), weekAgo, yesterday))!.map((row) => row.id)).not.toContain(owed);
  });

  it("refuses a range that runs backwards, is too long, or is not dates", async () => {
    expect(exportRange("2026-12-07", "2026-12-01")).toBeNull();
    expect(exportRange("2024-01-01", "2026-12-07")).toBeNull();
    expect(exportRange("yesterday", "2026-12-07")).toBeNull();
    expect(exportRange("2026-12-01", "2026-12-07")).not.toBeNull();
    expect(await officeVisits(f.actor(f.manager), "2026-12-07", "2026-12-01")).toBeNull();
  });

  it("is an Excel sheet with a heading row and one row per Visit, the name and total in it", async () => {
    const rows = (await officeVisits(f.actor(f.manager), today, today))!;
    const mine = rows.filter((row) => row.id === owed);
    const file = officeFile(mine, (key) => `หัว-${key}`, "งานซ่อมที่ปิดแล้ว");
    const sheet = unzipText(file, "xl/worksheets/sheet1.xml");
    for (const column of OFFICE_FILE_COLUMNS) expect(sheet).toContain(`หัว-${column.key}`);
    expect(sheet).toContain("ผู้ถือสัญญา คันที่หนึ่ง");
    expect(sheet).toContain("<v>1200</v>");
    expect(sheet).toContain(formatDateDigits(mine[0]!.closedAt));
    expect(sheet.match(/<row /g)).toHaveLength(2);
    expect(unzipText(file, "xl/workbook.xml")).toContain("งานซ่อมที่ปิดแล้ว");
    expect(unzipText(file, "[Content_Types].xml")).toContain("spreadsheetml.sheet.main+xml");
  });

  it("writes amounts in baht with their satang, and text safely", () => {
    const [row] = officeRows([
      {
        id: "x",
        number: 1001,
        closedAt: new Date("2026-12-07T03:00:00Z"),
        chargedName: "A & B <C>",
        owedSatang: 135_050,
        branchName: "สาขา A",
        plate: "1กข1234",
        cooperativeName: "สหกรณ์",
      },
    ]);
    // The approved layout: Visit number, closed date, plate, charged name, total.
    expect(row).toEqual(["V-1001", "07/12/2569", "1กข1234", "A & B <C>", { amount: 1350.5 }]);
    const sheet = unzipText(officeFile([], () => "h", "s"), "xl/worksheets/sheet1.xml");
    expect(sheet.match(/<row /g)).toHaveLength(1);
    const escaped = unzipText(
      officeFile(
        [{ id: "x", number: 1, closedAt: new Date(), chargedName: "A & B <C>", owedSatang: 1, branchName: "b", plate: "p", cooperativeName: "c" }],
        () => "h",
        "s",
      ),
      "xl/worksheets/sheet1.xml",
    );
    expect(escaped).toContain("A &amp; B &lt;C&gt;");
  });
});
