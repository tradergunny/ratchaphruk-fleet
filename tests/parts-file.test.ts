import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { addDaysInput, formatDateDigits, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts, type GivenInput } from "@/lib/handover";
import { dailyOverview } from "@/lib/overview";
import { createPart } from "@/lib/parts";
import {
  DETAIL_COLUMNS,
  partNote,
  partsFile,
  partsFileName,
  partsReport,
  partTotals,
  periodText,
  SUMMARY_COLUMNS,
  type PartsReport,
} from "@/lib/parts-file";
import { can } from "@/lib/permissions";
import { createRequisition, type LineInput, type Requester } from "@/lib/requisitions";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { STYLE } from "@/lib/xlsx";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";
import { readCells, rowCount, unzipText } from "./xlsx-read";

/**
 * Issue 21, as the founder ruled it on 2026-12-08: the Manager's Excel of
 * parts handed out over a date range. One test or more per rule and per
 * "Done when" line. Everyone and every part here is made up.
 */

const run = `pf-${Date.now()}`;
let f: Fixture;
let pads: string;
let oil: string;
let workItemId: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";
const today = todayInput();
const yesterday = addDaysInput(today, -1);
const twoDaysAgo = addDaysInput(today, -2);

const as = (who: Fixture["clerkA"]): Requester => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** 10:00 in Bangkok on that day. */
const morningOf = (day: string) => new Date(`${day}T03:00:00.000Z`);

/** A requisition from mechanicA, handed over as given by storekeeperA, and signed for unless told not to. */
async function requisition(lines: LineInput[], given: (lineIds: string[]) => GivenInput[], options: { forCar?: boolean; sign?: boolean } = {}) {
  const sent = await createRequisition(as(f.mechanicA), {
    workItemId: options.forCar === false ? undefined : workItemId,
    lines,
  });
  if (!sent.ok) throw new Error(sent.error);
  const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id }, orderBy: { position: "asc" } });
  const handed = await handOver(as(f.storekeeperA), sent.id, given(rows.map((row) => row.id)));
  if (!handed.ok) throw new Error(handed.error);
  if (options.sign === false) return sent.id;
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

/** Signs as if it were 10:00 on an earlier day: the clock is set back, only for Date. */
async function on<T>(day: string, act: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(morningOf(day));
  try {
    return await act();
  } finally {
    vi.useRealTimers();
  }
}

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
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: "9ทฉ3002", cooperativeId: coop.id });
  if (!car.ok) throw new Error(car.error);

  await on(twoDaysAgo, async () => {
    const visit = await openVisit(as(f.clerkA), {
      carId: car.id,
      mileage: "100000",
      symptom: "เบรกมีเสียง",
      chargedName: "ผู้รับผิดชอบ ทดสอบ",
    });
    if (!visit.ok) throw new Error(visit.error);
    const work = await addWork(as(f.mechanicA), visit.id, { text: "เปลี่ยนผ้าเบรกหน้า" });
    if (!work.ok) throw new Error(work.error);
    workItemId = work.id;
    // Two days ago: 2 pads.
    await requisition([{ partId: pads, quantity: 2 }], ([x]) => [{ lineId: x!, quantity: 2 }]);
  });
  await on(yesterday, async () => {
    // Yesterday: 4 pads asked for, 3 handed over; 3 brake oil; a typed clip with no price.
    await requisition(
      [
        { partId: pads, quantity: 4 },
        { partId: oil, quantity: 3 },
        { name: "คลิปล็อก", quantity: 1 },
      ],
      ([x, y, z]) => [
        { lineId: x!, quantity: 3 },
        { lineId: y!, quantity: 3 },
        { lineId: z!, quantity: 1 },
      ],
    );
  });
  // Today: rags for the workshop, one pad, and 8 pads handed over but not signed for.
  await requisition([{ name: "ผ้าเช็ดมือ", quantity: 5 }], ([x]) => [{ lineId: x!, quantity: 5 }], { forCar: false });
  await requisition([{ partId: pads, quantity: 1 }], ([x]) => [{ lineId: x!, quantity: 1 }]);
  await requisition([{ partId: pads, quantity: 8 }], ([x]) => [{ lineId: x!, quantity: 8 }], { sign: false });
});

afterAll(async () => {
  vi.useRealTimers();
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

const report = async (from: string, to: string, branchId: string | null = f.branchA.id) =>
  (await partsReport(f.actor(f.manager), branchId, from, to))!;

const sheets = (file: Uint8Array) => ({
  workbook: unzipText(file, "xl/workbook.xml"),
  summary: unzipText(file, "xl/worksheets/sheet1.xml"),
  detail: unzipText(file, "xl/worksheets/sheet2.xml"),
  styles: unzipText(file, "xl/styles.xml"),
});

describe("the rows match the Daily Overview for the same day and Branch", () => {
  it.each([
    ["two days ago", twoDaysAgo],
    ["yesterday", yesterday],
    ["today", today],
  ])("%s: the same parts, quantities and amounts, in the same order", async (_, day) => {
    const overview = (await dailyOverview(f.actor(f.manager), f.branchA.id, day))!;
    const file = await report(day, day);
    expect(overview.parts.length).toBeGreaterThan(0);
    expect(file.parts.map(({ branchName, ...rest }) => (expect(branchName).toBe("สาขา A"), rest))).toEqual(overview.parts);

    // And the sheet holds exactly those rows, under the heading.
    const detail = readCells(sheets(partsFile(file, new Date())).detail);
    overview.parts.forEach((part, i) => {
      const row = 4 + i;
      expect(detail.get(`F${row}`)?.text).toBe(part.partName);
      expect(detail.get(`G${row}`)?.value).toBe(part.quantity);
      expect(detail.get(`I${row}`)?.value).toBe(part.totalSatang == null ? undefined : part.totalSatang / 100);
    });
    expect(detail.get(`A${4 + overview.parts.length}`)?.text).toBe("รวมทั้งหมด");
    expect(detail.get(`I${4 + overview.parts.length}`)?.value).toBe(overview.totalSatang / 100);
  });

  it("leaves out what was only handed over, and another Branch's day is empty", async () => {
    const file = await report(today, today);
    expect(file.parts.map((p) => p.quantity)).toEqual([5, 1]);
    expect((await report(twoDaysAgo, today, f.branchB.id)).parts).toEqual([]);
  });
});

describe("a range of several days lists every handout in it, with correct totals", () => {
  it("lists all six handouts of the three days, oldest first, with who signed and who handed over", async () => {
    const file = await report(twoDaysAgo, today);
    expect(file.parts.map((p) => [p.partName, p.quantity])).toEqual([
      ["ผ้าเบรกหน้า (ทดสอบ)", 2],
      ["ผ้าเบรกหน้า (ทดสอบ)", 3],
      ["น้ำมันเบรก (ทดสอบ)", 3],
      ["คลิปล็อก", 1],
      ["ผ้าเช็ดมือ", 5],
      ["ผ้าเบรกหน้า (ทดสอบ)", 1],
    ]);
    expect(file.parts.map((p) => formatDateDigits(p.signedAt))).toEqual([
      formatDateDigits(morningOf(twoDaysAgo)),
      formatDateDigits(morningOf(yesterday)),
      formatDateDigits(morningOf(yesterday)),
      formatDateDigits(morningOf(yesterday)),
      formatDateDigits(new Date()),
      formatDateDigits(new Date()),
    ]);
    expect(new Set(file.parts.map((p) => p.mechanicName))).toEqual(new Set([f.mechanicA.name]));
    expect(new Set(file.parts.map((p) => p.storekeeperName))).toEqual(new Set([f.storekeeperA.name]));
    // A day earlier or later than the range adds nothing.
    expect((await report(addDaysInput(today, -5), addDaysInput(today, -3))).parts).toEqual([]);
  });

  it("totals each part, the most handed out first, and all of them", async () => {
    const file = await report(twoDaysAgo, today);
    expect(partTotals(file.parts).map((row) => [row.name, row.quantity, row.handouts, row.totalSatang])).toEqual([
      ["ผ้าเบรกหน้า (ทดสอบ)", 6, 3, 540_000],
      ["ผ้าเช็ดมือ", 5, 1, null],
      ["น้ำมันเบรก (ทดสอบ)", 3, 1, 54_150],
      ["คลิปล็อก", 1, 1, null],
    ]);

    const { summary, detail } = sheets(partsFile(file, new Date()));
    const s = readCells(summary);
    expect([4, 5, 6, 7].map((row) => s.get(`B${row}`)?.text)).toEqual([
      "ผ้าเบรกหน้า (ทดสอบ)",
      "ผ้าเช็ดมือ",
      "น้ำมันเบรก (ทดสอบ)",
      "คลิปล็อก",
    ]);
    expect(s.get("C4")?.value).toBe(6);
    // No part here is counted: none says what is left (issue 61).
    expect([4, 5, 6, 7].map((row) => s.get(`D${row}`)?.value)).toEqual([undefined, undefined, undefined, undefined]);
    expect(s.get("E4")?.value).toBe(900);
    expect(s.get("F4")?.value).toBe(5400);
    expect(s.get("F6")?.value).toBe(541.5);
    // A typed part has no price, and says so.
    expect(s.get("E5")?.value).toBeUndefined();
    expect(s.get("G5")?.text).toContain("ไม่มีราคา");
    // Yellow totals: 15 pieces, 5,941.50 baht, as formulas that add what a filter shows.
    expect(s.get("A8")).toMatchObject({ text: "รวมทั้งหมด", style: STYLE.total });
    expect(s.get("C8")).toMatchObject({ value: 15, formula: "SUBTOTAL(109,C4:C7)", style: STYLE.totalCount });
    expect(s.get("F8")).toMatchObject({ value: 5941.5, formula: "SUBTOTAL(109,F4:F7)", style: STYLE.totalAmount });
    expect(s.get("G8")?.text).toBe("ไม่รวม 2 รายการที่ไม่มีราคา");

    const d = readCells(detail);
    expect(rowCount(detail)).toBe(3 + 6 + 1);
    expect(d.get("G10")).toMatchObject({ value: 15, formula: "SUBTOTAL(109,G4:G9)" });
    expect(d.get("I10")).toMatchObject({ value: 5941.5, formula: "SUBTOTAL(109,I4:I9)" });
  });
});

describe("only a Manager can download it", () => {
  it("only the Manager holds the permission", () => {
    for (const role of ["CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const) {
      expect(can(role, "parts.export"), role).toBe(false);
    }
    expect(can("MANAGER", "parts.export")).toBe(true);
  });

  it("refuses anyone else at the data layer too", async () => {
    for (const who of [f.clerkA, f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(partsReport(f.actor(who), f.branchA.id, today, today)).rejects.toThrow(AccessError);
    }
  });

  it("refuses a range that runs backwards or is too long, and a Branch of another Workshop", async () => {
    expect(await partsReport(f.actor(f.manager), f.branchA.id, today, twoDaysAgo)).toBeNull();
    expect(await partsReport(f.actor(f.manager), f.branchA.id, "2024-01-01", today)).toBeNull();
    expect(await partsReport(f.actor(f.manager), "not-a-branch", today, today)).toBeNull();
  });
});

describe("it opens in Excel with Thai text, BE dates, frozen header and filters, and prints one page wide", () => {
  it("has the two sheets, สรุป then รายการเบิก, each with its headings", async () => {
    const { workbook, summary, detail } = sheets(partsFile(await report(today, today), new Date()));
    expect(workbook.indexOf('name="สรุป"')).toBeLessThan(workbook.indexOf('name="รายการเบิก"'));
    const s = readCells(summary);
    expect(SUMMARY_COLUMNS.map((_, i) => s.get(`${"ABCDEFG"[i]}3`)?.text)).toEqual([
      "ลำดับ",
      "อะไหล่",
      "จำนวนที่เบิก (ชิ้น)",
      "คงเหลือ (ชิ้น)",
      "ราคาต่อหน่วย (บาท)",
      "รวม (บาท)",
      "หมายเหตุ",
    ]);
    const d = readCells(detail);
    expect(DETAIL_COLUMNS.map((_, i) => d.get(`${"ABCDEFGHIJKL"[i]}3`)?.text)).toEqual([
      "ลำดับ",
      "วัน/เดือน/ปี",
      "สาขา",
      "ทะเบียนรถ",
      "งานซ่อม",
      "อะไหล่",
      "จำนวน",
      "ราคาต่อหน่วย (บาท)",
      "จำนวนเงิน (บาท)",
      "ช่างผู้เซ็นรับ",
      "ผู้จ่ายของ",
      "หมายเหตุ",
    ]);
    expect(SUMMARY_COLUMNS.every((_, i) => s.get(`${"ABCDEFG"[i]}3`)?.style === STYLE.header)).toBe(true);
  });

  it("names the Workshop, the Branch and the period in a yellow band, and dates in the Buddhist era", async () => {
    const file = await report(twoDaysAgo, today);
    const { summary, detail, styles } = sheets(partsFile(file, new Date()));
    const s = readCells(summary);
    expect(s.get("A1")).toMatchObject({ text: `รายงานการเบิกอะไหล่ · ${run} Workshop`, style: STYLE.title });
    expect(s.get("A2")?.text).toBe(`สาขา: สาขา A  ·  ${periodText(twoDaysAgo, today)}`);
    expect(s.get("A2")?.text).toMatch(/25\d\d ถึง .* 25\d\d$/);
    expect(summary).toContain('<mergeCell ref="A1:G1"/>');
    // The band and the totals are yellow; the band is in Thai, in Tahoma, a font with Thai.
    expect(styles).toContain('<fgColor rgb="FFFFFF00"/>');
    expect(styles).toContain('<name val="Tahoma"/>');
    const d = readCells(detail);
    expect(d.get("B4")?.text).toMatch(/^\d\d\/\d\d\/25\d\d$/);
    expect(d.get("B4")?.text).toBe(formatDateDigits(morningOf(twoDaysAgo)));
    expect(d.get("D4")?.text).toBe("9ทฉ3002");
    expect(d.get("E4")?.text).toMatch(/^V-\d+ · เปลี่ยนผ้าเบรกหน้า$/);
    // The workshop's own rags have no plate.
    expect(d.get("D8")?.text).toBe("ของใช้ในอู่");
  });

  it("keeps the band and headings in view, and puts a filter on every column", async () => {
    const { workbook, summary, detail } = sheets(partsFile(await report(twoDaysAgo, today), new Date()));
    for (const sheet of [summary, detail]) {
      expect(sheet).toContain('<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/>');
    }
    expect(summary).toContain('<autoFilter ref="A3:G7"/>');
    expect(detail).toContain('<autoFilter ref="A3:L9"/>');
    expect(workbook).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'รายการเบิก'!$A$3:$L$9</definedName>`);
  });

  it("prints on A4 landscape, one page wide, the band and headings on every page", async () => {
    const { workbook, summary, detail } = sheets(partsFile(await report(today, today), new Date()));
    for (const sheet of [summary, detail]) {
      expect(sheet).toContain('<pageSetUpPr fitToPage="1"/>');
      expect(sheet).toContain('<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>');
      expect(sheet).toContain("&amp;P / &amp;N");
    }
    expect(workbook).toContain(`<definedName name="_xlnm.Print_Titles" localSheetId="0">'สรุป'!$1:$3</definedName>`);
  });

  it("says so when nothing was handed out, with totals of nothing", async () => {
    const empty = await report(addDaysInput(today, -9), addDaysInput(today, -8));
    const { summary, detail } = sheets(partsFile(empty, new Date()));
    for (const sheet of [summary, detail]) {
      const cells = readCells(sheet);
      expect(cells.get("A4")?.text).toBe("ไม่มีการเบิกอะไหล่ในช่วงนี้");
      expect(cells.get("A5")?.text).toBe("รวมทั้งหมด");
      expect(rowCount(sheet)).toBe(5);
    }
  });

  it("covers every Branch when asked, each row naming its Branch", async () => {
    const all = await report(today, today, null);
    expect(all.branchName).toBeNull();
    expect(all.parts.map((p) => p.branchName)).toEqual(["สาขา A", "สาขา A"]);
    const s = readCells(sheets(partsFile(all, new Date())).summary);
    expect(s.get("A2")?.text).toContain("ทุกสาขา");
  });
});

describe("what each row says", () => {
  it("notes what was asked for when the parts room changed it, and a part with no price", async () => {
    const file = await report(yesterday, yesterday);
    expect(file.parts.map(partNote)).toEqual(["ขอ ผ้าเบรกหน้า (ทดสอบ) × 4", "", "ไม่อยู่ในรายการอะไหล่ ไม่มีราคา"]);
  });

  it("names the file by its range in plain letters, and one day as one day", () => {
    expect(partsFileName("2026-12-01", "2026-12-08")).toBe("parts-2026-12-01_2026-12-08.xlsx");
    expect(periodText("2026-12-08", "2026-12-08")).toBe("วันที่ 8 ธันวาคม 2569");
    expect(periodText("2026-12-01", "2026-12-08")).toBe("1 ธันวาคม 2569 ถึง 8 ธันวาคม 2569");
  });

  it("writes text safely", () => {
    const tricky: PartsReport = {
      workshopName: "A & B <อู่>",
      branchName: "สาขา",
      from: "2026-12-08",
      to: "2026-12-08",
      parts: [],
      stock: [],
    };
    expect(unzipText(partsFile(tricky, new Date()), "xl/worksheets/sheet1.xml")).toContain("A &amp; B &lt;อู่&gt;");
  });
});
