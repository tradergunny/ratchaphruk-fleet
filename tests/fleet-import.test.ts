import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forStaff } from "@/lib/access";
import { closeWithoutRepair, type Closer } from "@/lib/closing";
import { prismaUnscoped } from "@/lib/db";
import {
  ImportFileError,
  importCars,
  importerDb,
  parseCsv,
  parseImportDate,
  readCarsFile,
  type ImportReport,
} from "@/lib/fleet-import";
import { toDateInput } from "@/lib/dates";
import { openVisit } from "@/lib/visits";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 22: copying the workshop's list of cars from a file. One test or
 * more per rule in the issue. Every car, Cooperative and person here is
 * made up (issue 35).
 */

const run = `fi-${Date.now()}`;
let f: Fixture;
let plates = 0;
const TODAY = "2026-12-08";

/** A plate no other test in this run uses. */
const plate = () => `9ฟก${1000 + ++plates}`;

const HEADER = "plate,province,cooperative,holder_name,holder_phone,holder_since";
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n");

async function load(text: string, dryRun = false): Promise<ImportReport> {
  return importCars(importerDb(f.workshopId), f.workshopId, readCarsFile(text), { dryRun, today: TODAY });
}

/** The car's contract periods, oldest first, as plain values. */
async function periods(plateText: string) {
  const car = await prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId, plate: plateText } });
  const rows = await prismaUnscoped.contractPeriod.findMany({
    where: { carId: car.id },
    orderBy: { startsOn: "asc" },
    select: { startsOn: true, endsOn: true, driver: { select: { name: true, phone: true } } },
  });
  return rows.map((r) => ({
    name: r.driver.name,
    phone: r.driver.phone,
    startsOn: toDateInput(r.startsOn),
    endsOn: r.endsOn ? toDateInput(r.endsOn) : null,
  }));
}

/** Rows in the tables an import can write, for this Workshop. One query after another. */
async function snapshot() {
  const where = { where: { workshopId: f.workshopId } };
  return {
    cars: await prismaUnscoped.car.count(where),
    cooperatives: await prismaUnscoped.cooperative.count(where),
    drivers: await prismaUnscoped.driver.count(where),
    periods: await prismaUnscoped.contractPeriod.count(where),
    carRows: await prismaUnscoped.car.findMany({ ...where, orderBy: { plate: "asc" }, select: { plate: true, province: true, cooperativeId: true, updatedAt: true } }),
  };
}

beforeAll(async () => {
  f = await createFixture(run);
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("reading the file", () => {
  it("reads quoted fields, doubled quotes, line breaks in quotes, a BOM and CRLF", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",z')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["two\nlines", "z"],
    ]);
  });

  it("knows Thai headers, skips blank rows, and reports columns it does not use", () => {
    const { rows, unknownColumns } = readCarsFile("ทะเบียน,สหกรณ์,ผู้ถือสัญญา,หมายเหตุ\nทก 1,สหกรณ์ ก,สมมติ ทดสอบ,x\n,,,\n");
    expect(unknownColumns).toEqual(["หมายเหตุ"]);
    expect(rows).toEqual([
      { line: 2, plate: "ทก 1", province: "", cooperative: "สหกรณ์ ก", holderName: "สมมติ ทดสอบ", holderPhone: "", holderSince: "" },
    ]);
  });

  it("refuses a file without a plate column, before anything is written", async () => {
    const before = await snapshot();
    expect(() => readCarsFile("cooperative,holder_name\nสหกรณ์ ก,สมมติ")).toThrow(ImportFileError);
    expect(() => readCarsFile("")).toThrow(ImportFileError);
    expect(() => readCarsFile('plate\n"never closed')).toThrow(ImportFileError);
    expect(await snapshot()).toEqual(before);
  });

  it("reads ISO dates and day-first dates in either era", () => {
    for (const value of ["2026-01-05", "5/1/2026", "05/01/2569", "5.1.2569"]) {
      expect(parseImportDate(value) && toDateInput(parseImportDate(value)!), value).toBe("2026-01-05");
    }
    expect(parseImportDate("31/2/2026")).toBeNull();
    expect(parseImportDate("next week")).toBeNull();
  });
});

describe("copying cars, Cooperatives and Contract Holders", () => {
  it("adds a car not yet known, its Cooperative if new, and its Contract Holder from the day given", async () => {
    const p = plate();
    const report = await load(csv(`${p.slice(0, 3)} ${p.slice(3)},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ หนึ่ง,081-000-0001,5/1/2569`));
    expect(report.counts).toEqual({ created: 1, changed: 0, unchanged: 0, rejected: 0 });
    expect(report.cooperativesCreated).toEqual(["สหกรณ์นำเข้า ทดสอบ"]);
    expect(await periods(p)).toEqual([{ name: "ผู้ถือ หนึ่ง", phone: "0810000001", startsOn: "2026-01-05", endsOn: null }]);
  });

  it("running the same file twice changes nothing the second time", async () => {
    const [a, b] = [plate(), plate()];
    const file = csv(`${a},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ สอง,,2026-02-01`, `${b},ชลบุรี,สหกรณ์นำเข้า สอง,,,`);
    await load(file);
    const before = await snapshot();
    const again = await load(file);
    expect(again.counts).toEqual({ created: 0, changed: 0, unchanged: 2, rejected: 0 });
    expect(again.cooperativesCreated).toEqual([]);
    expect(await snapshot()).toEqual(before);
  });

  it("a different Contract Holder ends the old period, kept with its dates, and starts a new one", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ เก่า,,2026-01-05`));
    const report = await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ใหม่,,2026-09-15`));
    expect(report.rows[0]).toMatchObject({ result: "changed", what: ["Contract Holder → ผู้ถือ ใหม่"] });
    expect(await periods(p)).toEqual([
      { name: "ผู้ถือ เก่า", phone: null, startsOn: "2026-01-05", endsOn: "2026-09-15" },
      { name: "ผู้ถือ ใหม่", phone: null, startsOn: "2026-09-15", endsOn: null },
    ]);
  });

  it("a new holder with no start day starts today; one starting before the current holder is rejected", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ก,,2026-06-01`));
    const early = await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ข,,2026-05-01`));
    expect(early.rows[0]).toMatchObject({ result: "rejected", reason: "the contract starts before the current Contract Holder's" });
    await load(csv(`${p},,,ผู้ถือ ข,,`));
    expect((await periods(p)).at(-1)).toMatchObject({ name: "ผู้ถือ ข", startsOn: TODAY });
  });

  it("the same holder with a new phone updates the phone; a blank holder never ends a contract", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ เดิม,,2026-01-05`));
    const phone = await load(csv(`${p},,, ผู้ถือ  เดิม ,02-000-0002,`));
    expect(phone.rows[0]).toMatchObject({ result: "changed", what: ["Contract Holder's phone"] });
    const blank = await load(csv(`${p},,,,,`));
    expect(blank.rows[0]).toMatchObject({ result: "unchanged" });
    expect(await periods(p)).toEqual([{ name: "ผู้ถือ เดิม", phone: "020000002", startsOn: "2026-01-05", endsOn: null }]);
  });

  it("a changed Cooperative or province is copied", async () => {
    const p = plate();
    await load(csv(`${p},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,,,`));
    const report = await load(csv(`${p},นนทบุรี,สหกรณ์นำเข้า สอง,,,`));
    expect(report.rows[0]).toMatchObject({ result: "changed", what: ["Cooperative → สหกรณ์นำเข้า สอง", "province → นนทบุรี"] });
  });
});

describe("a plate twice in one file", () => {
  it("is rejected on every row it appears, ignoring spacing and province, and reported", async () => {
    const p = plate();
    const report = await load(
      csv(`${p},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,คนที่ หนึ่ง,,`, `${p.slice(0, 3)}-${p.slice(3)},ชลบุรี,สหกรณ์นำเข้า ทดสอบ,คนที่ สอง,,`),
    );
    expect(report.counts.rejected).toBe(2);
    for (const row of report.rows) {
      expect(row).toMatchObject({ result: "rejected", reason: "the plate appears on more than one row (lines 2, 3)" });
    }
    expect(await prismaUnscoped.car.count({ where: { workshopId: f.workshopId, plate: p } })).toBe(0);
  });
});

describe("a bad row never stops the rest", () => {
  it("rejects each bad row with its reason and copies the good ones", async () => {
    const [good, noCoop, badDate, badPhone] = [plate(), plate(), plate(), plate()];
    const report = await load(
      csv(
        `,,สหกรณ์นำเข้า ทดสอบ,,,`,
        `${noCoop},,,ผู้ถือ ก,,`,
        `${badDate},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ก,,next week`,
        `${badPhone},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ก,12,`,
        `${good},,สหกรณ์นำเข้า ทดสอบ,,081-000-0003,`,
        `${good}9,,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ก,,`,
      ),
    );
    expect(report.rows.map((row) => (row.result === "rejected" ? row.reason : row.result))).toEqual([
      "no plate",
      "a new car needs its Cooperative",
      'the contract start "next week" is not a date',
      "the phone is not a phone number",
      "a phone without the Contract Holder's name",
      "created",
    ]);
  });
});

describe("a dry run", () => {
  it("reports what would happen and writes nothing", async () => {
    const p = plate();
    const before = await snapshot();
    const report = await load(csv(`${p},,สหกรณ์ที่ยังไม่มี ทดสอบ,ผู้ถือ ก,,`), true);
    expect(report).toMatchObject({ dryRun: true, counts: { created: 1 }, cooperativesCreated: ["สหกรณ์ที่ยังไม่มี ทดสอบ"] });
    expect(await snapshot()).toEqual(before);
  });
});

describe("a dry run predicts the real run, and a rejected row writes nothing (Codex review)", () => {
  it("rejects the same rows in both modes", async () => {
    const file = csv(
      `${plate()}1234567890123,,สหกรณ์นำเข้า ทดสอบ,,,`,
      `${plate()},${"จ".repeat(41)},สหกรณ์นำเข้า ทดสอบ,,,`,
      `${plate()},,${"ส".repeat(81)},,,`,
      `${plate()},,สหกรณ์นำเข้า ทดสอบ,${"ช".repeat(81)},,`,
    );
    const reasons = (report: ImportReport) => report.rows.map((row) => (row.result === "rejected" ? row.reason : row.result));
    const expected = ["the plate is too long", "the province is too long", "a name is too long", "a name is too long"];
    expect(reasons(await load(file, true))).toEqual(expected);
    expect(reasons(await load(file))).toEqual(expected);
  });

  it("a row whose holder is refused leaves the car's Cooperative and province as they were", async () => {
    const p = plate();
    await load(csv(`${p},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ เดิม,,2026-01-05`));
    const before = await prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId, plate: p } });
    const report = await load(csv(`${p},นนทบุรี,สหกรณ์นำเข้า สอง,${"ช".repeat(81)},,`));
    expect(report.rows[0]).toMatchObject({ result: "rejected", reason: "a name is too long" });
    expect(await prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId, plate: p } })).toEqual(before);
    expect(await periods(p)).toEqual([{ name: "ผู้ถือ เดิม", phone: null, startsOn: "2026-01-05", endsOn: null }]);
  });
});

describe("Visits are never touched", () => {
  it("a closed Visit keeps the name it charged, and a Clerk's correction stays a Contract Mismatch", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ในระบบ,,2026-01-05`));
    const car = await prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId, plate: p } });
    const clerk: Closer = { ...f.actor(f.clerkA), staffId: f.clerkA.id, name: f.clerkA.name };
    const opened = await openVisit(clerk, { carId: car.id, mileage: "1000", symptom: "ทดสอบ", chargedName: "คนที่ เคาน์เตอร์รู้" });
    if (!opened.ok) throw new Error(opened.error);
    const closed = await closeWithoutRepair(clerk, opened.id, "ทดสอบ");
    if (!closed.ok) throw new Error(closed.error);
    const visitBefore = await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } });
    const mismatchBefore = await prismaUnscoped.contractMismatch.findFirstOrThrow({ where: { visitId: opened.id } });

    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ คนใหม่,,2026-10-01`));

    expect(await prismaUnscoped.visit.findUniqueOrThrow({ where: { id: opened.id } })).toEqual(visitBefore);
    const mismatchAfter = await prismaUnscoped.contractMismatch.findFirstOrThrow({ where: { visitId: opened.id } });
    expect(mismatchAfter).toEqual(mismatchBefore);
    expect(mismatchAfter.settledAt).toBeNull();
    expect(visitBefore.chargedName).toBe("คนที่ เคาน์เตอร์รู้");
  });
});

describe("the import writes as the Workshop's Manager would", () => {
  it("reaches only its own Workshop", async () => {
    const other = await importCars(forStaff(f.actor(f.manager)), f.workshopId, { rows: [] });
    expect(other.counts).toEqual({ created: 0, changed: 0, unchanged: 0, rejected: 0 });
    const db = importerDb(f.workshopId);
    const cars = await db.car.findMany({ select: { workshopId: true } });
    expect(cars.every((car) => car.workshopId === f.workshopId)).toBe(true);
  });
});
