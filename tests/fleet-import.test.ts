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
  readCarsTable,
  type ImportReport,
} from "@/lib/fleet-import";
import { toDateInput } from "@/lib/dates";
import { readFirstSheet, XlsxReadError } from "@/lib/read-xlsx";
import { openVisit } from "@/lib/visits";
import { xlsx, zipStored } from "@/lib/xlsx";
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
const NO_DETAILS = { chassis: "", brand: "", model: "", fuel: "", portfolio: "", rentalStatus: "" };

/** The owner's own list, as its Excel sheet reads: a title, a gap, their headings. All made up. */
const OWNER_HEADER = ["พอร์ต", "เลขเชสซี", "ทะเบียน", "สถานะรถ", "เลขเครื่อง", "ยี่ห้อ", "รุ่นรถ", "เชื้อเพลิง", "สหกรณ์", "", "วันที่จดทะเบียน", "   ชื่อคนขับ", "โทรศัพท์"];
const ownerList = (...rows: string[][]) => [["รายงานข้อมูลรถ"], [], OWNER_HEADER, ...rows];
const ownerRow = (p: string, over: Partial<Record<"portfolio" | "chassis" | "status" | "brand" | "model" | "fuel" | "name" | "phone", string>> = {}) => [
  over.portfolio ?? "0001 ทดสอบ (สมมติ)",
  over.chassis ?? `CH${p}`,
  p,
  over.status ?? "รถปล่อยเช่า",
  "ENG-1",
  over.brand ?? "TOYOTA",
  over.model ?? "ALTIS 1.6G AUTO",
  over.fuel ?? "NGV",
  "สหกรณ์นำเข้า ทดสอบ",
  "",
  "",
  over.name ?? "สมมติ คนเช่า",
  over.phone ?? "081-000-0199",
];
const loadList = (table: string[][], options: { withoutPeople?: boolean; dryRun?: boolean; listDay?: string } = {}) =>
  importCars(importerDb(f.workshopId), f.workshopId, readCarsTable(table, { withoutPeople: options.withoutPeople }), {
    dryRun: options.dryRun,
    today: TODAY,
    listDay: options.listDay,
  });
const carOf = (p: string) => prismaUnscoped.car.findFirstOrThrow({ where: { workshopId: f.workshopId, plate: p } });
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
      { line: 2, plate: "ทก 1", province: "", cooperative: "สหกรณ์ ก", holderName: "สมมติ ทดสอบ", holderPhone: "", holderSince: "", ...NO_DETAILS },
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
    expect(report.counts).toEqual({ created: 1, changed: 0, unchanged: 0, repeated: 0, rejected: 0 });
    expect(report.cooperativesCreated).toEqual(["สหกรณ์นำเข้า ทดสอบ"]);
    expect(await periods(p)).toEqual([{ name: "ผู้ถือ หนึ่ง", phone: "0810000001", startsOn: "2026-01-05", endsOn: null }]);
  });

  it("running the same file twice changes nothing the second time", async () => {
    const [a, b] = [plate(), plate()];
    const file = csv(`${a},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ สอง,,2026-02-01`, `${b},ชลบุรี,สหกรณ์นำเข้า สอง,,,`);
    await load(file);
    const before = await snapshot();
    const again = await load(file);
    expect(again.counts).toEqual({ created: 0, changed: 0, unchanged: 2, repeated: 0, rejected: 0 });
    expect(again.cooperativesCreated).toEqual([]);
    expect(await snapshot()).toEqual(before);
  });

  it("a different Contract Holder ends the old period, kept with its dates, and starts a new one", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ เก่า,,2026-01-05`));
    const report = await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ใหม่,,2026-09-15`));
    expect(report.rows[0]).toMatchObject({ result: "changed", what: ["Renter → ผู้ถือ ใหม่"] });
    expect(await periods(p)).toEqual([
      { name: "ผู้ถือ เก่า", phone: null, startsOn: "2026-01-05", endsOn: "2026-09-15" },
      { name: "ผู้ถือ ใหม่", phone: null, startsOn: "2026-09-15", endsOn: null },
    ]);
  });

  it("a new holder with no start day starts today; one starting before the current holder is rejected", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ก,,2026-06-01`));
    const early = await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ ข,,2026-05-01`));
    expect(early.rows[0]).toMatchObject({ result: "rejected", reason: "the contract starts before the current Renter's" });
    await load(csv(`${p},,,ผู้ถือ ข,,`));
    expect((await periods(p)).at(-1)).toMatchObject({ name: "ผู้ถือ ข", startsOn: TODAY });
  });

  it("the same holder with a new phone updates the phone; a blank holder never ends a contract", async () => {
    const p = plate();
    await load(csv(`${p},,สหกรณ์นำเข้า ทดสอบ,ผู้ถือ เดิม,,2026-01-05`));
    const phone = await load(csv(`${p},,, ผู้ถือ  เดิม ,02-000-0002,`));
    expect(phone.rows[0]).toMatchObject({ result: "changed", what: ["Renter's phone"] });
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
  it("counts once when the rows say the same thing, ignoring spacing (decision 45)", async () => {
    const p = plate();
    const row = `${p},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,คนที่ หนึ่ง,,`;
    const report = await load(csv(row, `${p.slice(0, 3)}-${p.slice(3)},กรุงเทพมหานคร,สหกรณ์นำเข้า  ทดสอบ,คนที่ หนึ่ง,,`, row));
    expect(report.counts).toEqual({ created: 1, changed: 0, unchanged: 0, repeated: 2, rejected: 0 });
    expect(report.rows[1]).toEqual({ line: 3, plate: p, result: "repeated", firstLine: 2 });
    expect(await prismaUnscoped.car.count({ where: { workshopId: f.workshopId, plate: p } })).toBe(1);
    expect(await periods(p)).toHaveLength(1);
  });

  it("is rejected on every row when the rows disagree, and reported", async () => {
    const p = plate();
    const report = await load(
      csv(`${p},กรุงเทพมหานคร,สหกรณ์นำเข้า ทดสอบ,คนที่ หนึ่ง,,`, `${p.slice(0, 3)}-${p.slice(3)},ชลบุรี,สหกรณ์นำเข้า ทดสอบ,คนที่ สอง,,`),
    );
    expect(report.counts.rejected).toBe(2);
    for (const row of report.rows) {
      expect(row).toMatchObject({ result: "rejected", reason: "the plate appears on more than one row, and the rows disagree (lines 2, 3)" });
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
      "created",
      "a phone without the Renter's name",
      "created",
    ]);
    // A phone that is not one is left out; its Renter is still read.
    expect(report.phonesUnread).toBe(1);
    expect(await periods(badPhone)).toEqual([{ name: "ผู้ถือ ก", phone: null, startsOn: TODAY, endsOn: null }]);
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
    expect(other.counts).toEqual({ created: 0, changed: 0, unchanged: 0, repeated: 0, rejected: 0 });
    const db = importerDb(f.workshopId);
    const cars = await db.car.findMany({ select: { workshopId: true } });
    expect(cars.every((car) => car.workshopId === f.workshopId)).toBe(true);
  });
});

describe("the owner's own Excel list (decisions 42 to 47)", () => {
  it("reads an Excel file we wrote ourselves back as rows of text", () => {
    const rows = readFirstSheet(xlsx("รถ", ["ทะเบียน", "ยี่ห้อ"], [["ทก 1 & <2>", "MG"], [null, "TOYOTA"]]));
    expect(rows).toEqual([["ทะเบียน", "ยี่ห้อ"], ["ทก 1 & <2>", "MG"], ["", "TOYOTA"]]);
  });

  it("reads a packed file with shared strings, numbers and gaps, as Excel itself writes", () => {
    const text = (xml: string) => new TextEncoder().encode(xml);
    const sheet =
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
      '<row r="3"><c r="B3"><v>42</v></c><c r="C3" t="s"><v>2</v></c></row></sheetData></worksheet>';
    const stored = zipStored([
      ["xl/workbook.xml", text('<workbook><sheets><sheet name="Sheet2" sheetId="2" r:id="rId7"/></sheets></workbook>')],
      ["xl/_rels/workbook.xml.rels", text('<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet9.xml"/></Relationships>')],
      ["xl/sharedStrings.xml", text('<sst><si><t>ทะเบียน</t></si><si><r><t>ยี่</t></r><r><t xml:space="preserve">ห้อ</t></r></si><si><t>A&amp;B</t></si></sst>')],
      ["xl/worksheets/sheet9.xml", text(sheet)],
    ]);
    expect(readFirstSheet(stored)).toEqual([["ทะเบียน", "", "ยี่ห้อ"], [], ["", "42", "A&B"]]);
    expect(() => readFirstSheet(text("not a zip at all, just some words in a file"))).toThrow(XlsxReadError);
  });

  it("finds the headings under a title, and reads the owner's own column names", () => {
    const { rows, unknownColumns } = readCarsTable(ownerList(ownerRow("ทก 7001")));
    expect(unknownColumns).toEqual(["เลขเครื่อง", "วันที่จดทะเบียน"]);
    expect(rows).toEqual([
      {
        line: 4,
        plate: "ทก 7001",
        province: "",
        cooperative: "สหกรณ์นำเข้า ทดสอบ",
        holderName: "สมมติ คนเช่า",
        holderPhone: "081-000-0199",
        holderSince: "",
        chassis: "CHทก 7001",
        brand: "TOYOTA",
        model: "ALTIS 1.6G AUTO",
        fuel: "NGV",
        portfolio: "0001 ทดสอบ (สมมติ)",
        rentalStatus: "รถปล่อยเช่า",
      },
    ]);
  });

  it("without people, no name, phone or contract is read or written", async () => {
    const p = plate();
    const before = await snapshot();
    const report = await loadList(ownerList(ownerRow(p)), { withoutPeople: true, listDay: "2026-12-12" });
    expect(report).toMatchObject({ withoutPeople: true, counts: { created: 1 } });
    expect(report.rows[0]).toEqual({ line: 4, plate: p, result: "created", what: ["car added"] });
    const after = await snapshot();
    expect(after.drivers).toBe(before.drivers);
    expect(after.periods).toBe(before.periods);
    expect(await carOf(p)).toMatchObject({
      chassisNumber: `CH${p}`,
      brand: "TOYOTA",
      model: "ALTIS 1.6G AUTO",
      fuel: "NGV",
      portfolio: "0001 ทดสอบ (สมมติ)",
      rentalStatus: "รถปล่อยเช่า",
    });
    expect(toDateInput((await carOf(p)).listReadOn!)).toBe("2026-12-12");
  });

  it("a newer list changes what it says about the car, a blank cell changes nothing, and the same list twice changes nothing", async () => {
    const p = plate();
    await loadList(ownerList(ownerRow(p)), { withoutPeople: true, listDay: "2026-12-01" });
    const newer = ownerList(ownerRow(p, { status: "คืนรถ", fuel: "", portfolio: "0002 ทดสอบ" }));
    const report = await loadList(newer, { withoutPeople: true, listDay: "2026-12-08" });
    expect(report.rows[0]).toMatchObject({ result: "changed", what: ["Portfolio → 0002 ทดสอบ", "Rental status → คืนรถ"] });
    expect(await carOf(p)).toMatchObject({ rentalStatus: "คืนรถ", fuel: "NGV", portfolio: "0002 ทดสอบ" });
    expect(toDateInput((await carOf(p)).listReadOn!)).toBe("2026-12-08");

    const stamped = await carOf(p);
    const again = await loadList(newer, { withoutPeople: true, listDay: "2026-12-08" });
    expect(again.counts).toMatchObject({ unchanged: 1, changed: 0 });
    expect(await carOf(p)).toEqual(stamped);
  });

  it("a name on a car that is returned or seized is not its Renter (decision 43)", async () => {
    const [returned, seized, rented] = [plate(), plate(), plate()];
    const report = await loadList(
      ownerList(ownerRow(returned, { status: "คืนรถ" }), ownerRow(seized, { status: "รถยึด" }), ownerRow(rented)),
    );
    expect(report.namesNotRented).toBe(2);
    expect(await periods(returned)).toEqual([]);
    expect(await periods(seized)).toEqual([]);
    expect(await periods(rented)).toEqual([{ name: "สมมติ คนเช่า", phone: "0810000199", startsOn: TODAY, endsOn: null }]);
  });

  it("gives a mobile number back the leading 0 that Excel dropped", async () => {
    const p = plate();
    await loadList(ownerList(ownerRow(p, { phone: "810000197" })));
    expect(await periods(p)).toEqual([{ name: "สมมติ คนเช่า", phone: "0810000197", startsOn: TODAY, endsOn: null }]);
  });

  it("a row whose cells have slipped sideways is rejected, and names no Cooperative", async () => {
    const [good, slipped] = [plate(), plate()];
    const bad = ownerRow(slipped);
    bad.splice(5, 0, ""); // everything from the brand on moves one column right
    const before = await snapshot();
    const report = await loadList(ownerList(bad, ownerRow(good)), { withoutPeople: true });
    expect(report.rows.map((row) => (row.result === "rejected" ? row.reason : row.result))).toEqual([
      "a value sits under a column with no heading: the row's cells have slipped sideways",
      "created",
    ]);
    expect((await snapshot()).cooperatives).toBe(before.cooperatives);
  });

  it("two rows with one plate and different chassis numbers are both rejected", async () => {
    const p = plate();
    const report = await loadList(ownerList(ownerRow(p, { chassis: "CH-A" }), ownerRow(p, { chassis: "CH-B" })), { withoutPeople: true });
    expect(report.counts).toMatchObject({ rejected: 2, created: 0 });
  });

  it("rows that differ only in the phone count once when people are left out", async () => {
    const p = plate();
    const report = await loadList(ownerList(ownerRow(p), ownerRow(p, { phone: "081-000-0198" })), { withoutPeople: true });
    expect(report.counts).toMatchObject({ created: 1, repeated: 1, rejected: 0 });
  });
});
