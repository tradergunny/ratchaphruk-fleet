import { formatDateDigits, parseDateInput } from "@/lib/dates";
import type { ReportFigures, RevenueReport } from "@/lib/reports";
import { workbook, type Sheet, type SheetCell } from "@/lib/xlsx";

/**
 * The revenue report as an Excel file (issue 34): the figures on the screen,
 * one sheet for each way of adding them up, by day, by month and by car.
 * Each sheet has a heading row kept in view, its rows oldest first (cars:
 * the most charged first), and a totals row.
 *
 * PROVISIONAL (2026-12-09): the workshop has not yet said whether it wants
 * this file or what it should hold (docs/milestones/M9-reports-questions.md).
 * When it does, change the columns here and their headings (messages:
 * reportsFile).
 */

export const REPORT_FILE_COLUMNS = [
  { key: "visits", width: 10, value: (f: ReportFigures) => f.visits, count: true },
  { key: "contractHolderWork", width: 16, value: (f: ReportFigures) => f.contractHolder.workSatang },
  { key: "contractHolderParts", width: 16, value: (f: ReportFigures) => f.contractHolder.partsSatang },
  { key: "contractHolder", width: 16, value: (f: ReportFigures) => f.contractHolder.totalSatang },
  { key: "cooperativeWork", width: 16, value: (f: ReportFigures) => f.cooperative.workSatang },
  { key: "cooperativeParts", width: 16, value: (f: ReportFigures) => f.cooperative.partsSatang },
  { key: "cooperative", width: 16, value: (f: ReportFigures) => f.cooperative.totalSatang },
  { key: "revenue", width: 16, value: (f: ReportFigures) => f.revenueSatang },
  { key: "partsCost", width: 16, value: (f: ReportFigures) => f.partsCostSatang },
  { key: "left", width: 16, value: (f: ReportFigures) => f.leftSatang },
  { key: "unpricedParts", width: 12, value: (f: ReportFigures) => f.unpricedParts, count: true },
] as const;

export type ReportColumn = (typeof REPORT_FILE_COLUMNS)[number]["key"];
export type ReportSheet = "days" | "months" | "cars";

/** The file's words: each sheet's name and first heading, each column's heading, and the totals row's label. */
export type ReportFileWords = {
  sheet: (sheet: ReportSheet) => string;
  first: (sheet: ReportSheet) => string;
  column: (key: ReportColumn) => string;
  total: string;
};

/** One row's figure cells: counts as they are, amounts in baht with their satang kept exactly. */
const figureCells = (figures: ReportFigures, total = false): SheetCell[] =>
  REPORT_FILE_COLUMNS.map((column) =>
    "count" in column
      ? { number: column.value(figures), style: total ? "totalCount" : "cellCount" }
      : { number: column.value(figures) / 100, style: total ? "totalAmount" : "cellAmount" },
  );

function sheet(name: ReportSheet, rows: [label: string, figures: ReportFigures][], total: ReportFigures, words: ReportFileWords): Sheet {
  return {
    name: words.sheet(name),
    rows: [
      [{ text: words.first(name), style: "header" }, ...REPORT_FILE_COLUMNS.map((column): SheetCell => ({ text: words.column(column.key), style: "header" }))],
      ...rows.map(([label, figures]): SheetCell[] => [{ text: label, style: "cellCentre" }, ...figureCells(figures)]),
      [{ text: words.total, style: "total" }, ...figureCells(total, true)],
    ],
    widths: [14, ...REPORT_FILE_COLUMNS.map((column) => column.width)],
    heights: { 1: 36 },
    frozenRows: 1,
  };
}

/** "12/2569": a month as the day sheet writes its dates, without the day. */
const monthDigits = (month: string) => formatDateDigits(parseDateInput(`${month}-01`)!).slice(3);

/** The .xlsx itself. */
export function reportFile(report: RevenueReport, words: ReportFileWords) {
  return workbook([
    sheet("days", report.days.toReversed().map((row) => [formatDateDigits(parseDateInput(row.day)!), row]), report.total, words),
    sheet("months", report.months.toReversed().map((row) => [monthDigits(row.month), row]), report.total, words),
    sheet("cars", report.cars.map((row) => [row.plate, row]), report.total, words),
  ]);
}

/** "revenue-report-2026-12-01_2026-12-07.xlsx". */
export const reportFileName = (from: string, to: string) => `revenue-report-${from}_${to}.xlsx`;
