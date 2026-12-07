import { formatDateDigits } from "@/lib/dates";
import { formatVisitNumber } from "@/lib/visit-number";
import type { OfficeVisit } from "@/lib/office";
import { xlsx, type Cell } from "@/lib/xlsx";

/**
 * The office's file of closed Visits (issue 27, decision 7): what the office
 * types into its instalment program.
 *
 * PROVISIONAL. The workshop has not yet said how a repair charge reaches
 * that program today (docs/milestones/M9-fleet-repair-trial.md, open
 * questions). Until it does, this is an Excel sheet, one row per Visit, in
 * the columns below. When the answer comes, change this file: the columns,
 * their order, and their headings (messages: officeFile.columns).
 */

export const OFFICE_FILE_COLUMNS = [
  { key: "visit", width: 10, value: (v: OfficeVisit): Cell => formatVisitNumber(v.number) },
  { key: "closedOn", width: 12, value: (v: OfficeVisit): Cell => formatDateDigits(v.closedAt) },
  { key: "plate", width: 14, value: (v: OfficeVisit): Cell => v.plate },
  { key: "cooperative", width: 24, value: (v: OfficeVisit): Cell => v.cooperativeName },
  { key: "branch", width: 18, value: (v: OfficeVisit): Cell => v.branchName },
  { key: "chargedName", width: 30, value: (v: OfficeVisit): Cell => v.chargedName },
  // Baht, as a number the program can read; satang kept exactly.
  { key: "owed", width: 14, value: (v: OfficeVisit): Cell => ({ amount: v.owedSatang / 100 }) },
] as const;

export type OfficeColumn = (typeof OFFICE_FILE_COLUMNS)[number]["key"];

/** The file's rows, in OFFICE_FILE_COLUMNS order. */
export const officeRows = (visits: OfficeVisit[]): Cell[][] =>
  visits.map((visit) => OFFICE_FILE_COLUMNS.map((column) => column.value(visit)));

/** The .xlsx itself. `heading` names each column, `sheet` the sheet. */
export function officeFile(visits: OfficeVisit[], heading: (key: OfficeColumn) => string, sheet: string) {
  return xlsx(
    sheet,
    OFFICE_FILE_COLUMNS.map((column) => heading(column.key)),
    officeRows(visits),
    OFFICE_FILE_COLUMNS.map((column) => column.width),
  );
}

/** "office-file-2026-12-01_2026-12-07.xlsx". */
export const officeFileName = (from: string, to: string) => `office-file-${from}_${to}.xlsx`;
