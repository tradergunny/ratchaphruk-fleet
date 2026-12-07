import { createTranslator } from "next-intl";
import th from "@/messages/th.json";
import { AccessError, forStaff, type Actor } from "@/lib/access";
import { formatDate, formatDateDigits, formatTime, parseDateInput } from "@/lib/dates";
import { exportRange } from "@/lib/office";
import { signedParts, type UsedPart } from "@/lib/overview";
import { can } from "@/lib/permissions";
import { leftAt, stockLeft } from "@/lib/stock";
import { formatVisitNumber } from "@/lib/visit-number";
import { columnName, workbook, type Sheet, type SheetCell, type StyleName } from "@/lib/xlsx";

/**
 * The Manager's Excel of parts handed out (issue 21, decision 35, ruled by
 * the founder on 2026-12-08 after seeing the workshop's paper sheets): every
 * part handed over and signed for in a date range, at one Branch or all,
 * with Parts List prices.
 *
 * Two sheets, laid out like the owner's own: a yellow title band naming the
 * Workshop, the Branch and the period, a frozen heading row with a filter on
 * every column, yellow totals, and one landscape A4 page wide when printed.
 * - สรุป: one row per part, the most handed out first.
 * - รายการเบิก: one row per part on each requisition signed for.
 *
 * Its rows are the Daily Overview's (lib/overview.ts signedParts): the same
 * read, so a day at a Branch always agrees with the screen. Its text is
 * always Thai (messages: partsFile).
 *
 * สรุป also says what is left in stock (คงเหลือ) of each part the Manager
 * counts (issue 61), at the end of the period, at the Branch or at all of
 * them (lib/stock.ts). A counted part is listed even when none was handed
 * out, as on the owner's own stock sheet; a part not counted has no figure.
 */

function assertManager(actor: Actor) {
  if (!can(actor.role, "parts.export")) throw new AccessError(`a ${actor.role} cannot download the parts file`);
}

/**
 * What the file holds: the parts signed for between `from` and `to`
 * (Bangkok days, both included) at one Branch, or at every Branch when
 * `branchId` is null. Null for a range exportRange refuses or a Branch out
 * of reach.
 */
export async function partsReport(manager: Actor, branchId: string | null, from: string, to: string) {
  assertManager(manager);
  const range = exportRange(from, to);
  if (!range) return null;
  const db = forStaff(manager);
  // One after another: the local dev database mixes up simultaneous queries.
  const branches = await db.branch.findMany({ select: { id: true, name: true } });
  const branch = branchId ? branches.find((b) => b.id === branchId) : null;
  if (branchId && !branch) return null;
  const workshop = await db.workshop.findUniqueOrThrow({ where: { id: manager.workshopId }, select: { name: true } });
  const parts = await signedParts(db, {
    ...(branchId ? { branchId } : {}),
    signedAt: { gte: range.start, lt: range.end },
  });
  // What remains at the end of the period: no later than now.
  const at = new Date(Math.min(range.end.getTime(), Date.now()));
  const left = await stockLeft(db, { at });
  const counted = left.size
    ? await db.part.findMany({
        where: { id: { in: [...left.keys()] } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, priceSatang: true },
      })
    : [];
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  return {
    workshopName: workshop.name,
    /** Null for every Branch. */
    branchName: branch?.name ?? null,
    from,
    to,
    parts: parts.map((part) => ({ ...part, branchName: branchName.get(part.branchId) ?? "" })),
    /** Each counted part and what is left of it. */
    stock: counted.map((part) => ({
      partId: part.id,
      name: part.name,
      unitSatang: part.priceSatang as number,
      left: leftAt(left.get(part.id) ?? [], branchId),
    })),
  };
}

export type PartsReport = NonNullable<Awaited<ReturnType<typeof partsReport>>>;
export type ReportPart = PartsReport["parts"][number];

/** One part, totalled over the range: a row of สรุป. */
export type PartTotal = {
  key: string;
  name: string;
  quantity: number;
  /** Times it was handed out. */
  handouts: number;
  /** Null for a typed part not on the Parts List. */
  unitSatang: number | null;
  totalSatang: number | null;
  /** What is left in stock; null for a part that is not counted. */
  left: number | null;
};

/** A counted part and what is left of it (issue 61). */
export type CountedStock = { partId: string; name: string; unitSatang: number; left: number };

/**
 * สรุป's rows: one per part, the most pieces first, then the most money, then
 * by name. A counted part (`stock`) says what is left, and is listed even
 * when none was handed out.
 */
export function partTotals(parts: UsedPart[], stock: CountedStock[] = []): PartTotal[] {
  const leftOf = new Map(stock.map((s) => [s.partId, s]));
  const totals = new Map<string, PartTotal>();
  for (const part of parts) {
    // A typed part has no id: the same typed name is the same part here.
    const key = part.partId ?? `typed:${part.partName}`;
    const entry =
      totals.get(key) ??
      ({ key, name: part.partName, quantity: 0, handouts: 0, unitSatang: part.unitSatang, totalSatang: null, left: part.partId ? (leftOf.get(part.partId)?.left ?? null) : null } as PartTotal);
    entry.quantity += part.quantity;
    entry.handouts += 1;
    if (part.totalSatang != null) entry.totalSatang = (entry.totalSatang ?? 0) + part.totalSatang;
    totals.set(key, entry);
  }
  for (const counted of stock) {
    if (totals.has(counted.partId)) continue;
    totals.set(counted.partId, {
      key: counted.partId,
      name: counted.name,
      quantity: 0,
      handouts: 0,
      unitSatang: counted.unitSatang,
      totalSatang: 0,
      left: counted.left,
    });
  }
  return [...totals.values()].sort(
    (a, b) => b.quantity - a.quantity || (b.totalSatang ?? 0) - (a.totalSatang ?? 0) || a.name.localeCompare(b.name, "th"),
  );
}

const t = createTranslator({ locale: "th", messages: th, namespace: "partsFile" });

/** Satang as baht, the number a sheet adds up. */
const baht = (satang: number) => satang / 100;

type Column = { key: string; width: number };

/** สรุป's columns: what is left (คงเหลือ, issue 61) after quantity. */
export const SUMMARY_COLUMNS = [
  { key: "number", width: 7 },
  { key: "part", width: 38 },
  { key: "quantity", width: 12 },
  { key: "left", width: 12 },
  { key: "unitPrice", width: 15 },
  { key: "amount", width: 16 },
  { key: "note", width: 32 },
] as const satisfies readonly Column[];

/** รายการเบิก's columns. */
export const DETAIL_COLUMNS = [
  { key: "number", width: 7 },
  { key: "date", width: 12 },
  { key: "branch", width: 13 },
  { key: "plate", width: 13 },
  { key: "work", width: 26 },
  { key: "part", width: 26 },
  { key: "quantity", width: 9 },
  { key: "unitPrice", width: 12 },
  { key: "amount", width: 13 },
  { key: "mechanic", width: 16 },
  { key: "storekeeper", width: 16 },
  { key: "note", width: 24 },
] as const satisfies readonly Column[];

/** The rows above the table: the yellow band, then the headings. */
export const TITLE_ROWS = 2;
export const HEADING_ROW = TITLE_ROWS + 1;
const FIRST_ROW = HEADING_ROW + 1;

const text = (value: string, style: StyleName = "cell"): SheetCell => (value ? { text: value, style } : { style });
const number = (value: number, style: StyleName): SheetCell => ({ number: value, style });
const blank = (style: StyleName = "cell"): SheetCell => ({ style });

/** "1 ธันวาคม 2569 ถึง 8 ธันวาคม 2569", or "วันที่ 8 ธันวาคม 2569" for one day. */
export function periodText(from: string, to: string): string {
  const day = (value: string) => formatDate(parseDateInput(value)!, "th");
  return from === to ? t("oneDay", { day: day(from) }) : t("days", { from: day(from), to: day(to) });
}

/** What the parts room changed, or that a typed part has no price: รายการเบิก's note. */
export function partNote(part: UsedPart): string {
  const notes: string[] = [];
  if (part.askedName !== part.partName || part.askedQuantity !== part.quantity) {
    notes.push(t("notes.asked", { name: part.askedName, quantity: part.askedQuantity }));
  }
  if (part.unitSatang == null) notes.push(t("notes.unpriced"));
  return notes.join(" · ");
}

/**
 * One sheet: the yellow band over the table, the heading row, the rows (or a
 * line saying there are none), then the yellow totals. `totals` gives the
 * totals row's cell for each column after the label; `labelSpan` is how many
 * columns the label covers.
 */
function table(
  name: string,
  columns: readonly Column[],
  heading: (key: string) => string,
  band: [string, string],
  rows: SheetCell[][],
  labelSpan: number,
  totals: (first: number, last: number) => SheetCell[],
  footer: string,
): Sheet {
  const lastColumn = columnName(columns.length - 1);
  const filled = (cells: SheetCell[], style: StyleName) => [
    ...cells,
    ...Array.from({ length: columns.length - cells.length }, () => blank(style)),
  ];
  const body = rows.length
    ? rows
    : [filled([text(t("none"), "none")], "none")];
  const last = HEADING_ROW + body.length;
  const totalRow = last + 1;
  return {
    name,
    rows: [
      filled([text(band[0], "title")], "title"),
      filled([text(band[1], "subtitle")], "subtitle"),
      columns.map((column) => text(heading(column.key), "header")),
      ...body,
      filled(
        [
          text(t("total"), "total"),
          ...Array.from({ length: labelSpan - 1 }, () => blank("total")),
          ...totals(FIRST_ROW, last),
        ],
        "total",
      ),
    ],
    widths: columns.map((column) => column.width),
    heights: { 1: 30, 2: 22, [HEADING_ROW]: 34, [totalRow]: 22 },
    merges: [
      `A1:${lastColumn}1`,
      `A2:${lastColumn}2`,
      ...(rows.length ? [] : [`A${FIRST_ROW}:${lastColumn}${FIRST_ROW}`]),
      ...(labelSpan > 1 ? [`A${totalRow}:${columnName(labelSpan - 1)}${totalRow}`] : []),
    ],
    frozenRows: HEADING_ROW,
    filter: `A${HEADING_ROW}:${lastColumn}${last}`,
    print: { titleRows: HEADING_ROW, footerLeft: footer },
  };
}

/** A column's letter by its key. */
const letter = (columns: readonly Column[], key: string) => columnName(columns.findIndex((c) => c.key === key));

/** A total that adds what is shown: a filtered-out row is left out (SUBTOTAL 109). */
function sumCell(columns: readonly Column[], key: string, first: number, last: number, value: number, style: StyleName) {
  const at = letter(columns, key);
  return { formula: `SUBTOTAL(109,${at}${first}:${at}${last})`, value, style } satisfies SheetCell;
}

/** The .xlsx: สรุป, then รายการเบิก. `madeAt` is printed in the footer, with where the prices come from. */
export function partsFile(report: PartsReport, madeAt: Date): Uint8Array<ArrayBuffer> {
  const band: [string, string] = [
    t("title", { workshop: report.workshopName }),
    t("subtitle", { branch: report.branchName ?? t("allBranches"), period: periodText(report.from, report.to) }),
  ];
  const footer = t("footer", { date: formatDate(madeAt, "th", "short"), time: formatTime(madeAt) });
  const totalQuantity = report.parts.reduce((sum, part) => sum + part.quantity, 0);
  const totalSatang = report.parts.reduce((sum, part) => sum + (part.totalSatang ?? 0), 0);
  const unpriced = report.parts.filter((part) => part.totalSatang == null).length;

  const totals = partTotals(report.parts, report.stock);
  const summary = table(
    t("summarySheet"),
    SUMMARY_COLUMNS,
    (key) => t(`summaryColumns.${key}` as "summaryColumns.part"),
    band,
    totals.map((row, i) => [
      number(i + 1, "cellCentre"),
      text(row.name),
      number(row.quantity, "cellCount"),
      row.left == null ? blank("cellCount") : number(row.left, "cellCount"),
      row.unitSatang == null ? blank("cellAmount") : number(baht(row.unitSatang), "cellAmount"),
      row.totalSatang == null ? blank("cellAmount") : number(baht(row.totalSatang), "cellAmount"),
      text(
        [t("notes.handouts", { count: row.handouts }), ...(row.unitSatang == null ? [t("notes.unpriced")] : [])].join(
          " · ",
        ),
      ),
    ]),
    2,
    (first, last) =>
      totals.length
        ? [
            sumCell(SUMMARY_COLUMNS, "quantity", first, last, totalQuantity, "totalCount"),
            // Different parts' pieces left are not added up.
            blank("total"),
            blank("total"),
            sumCell(SUMMARY_COLUMNS, "amount", first, last, baht(totalSatang), "totalAmount"),
            text(unpriced ? t("unpricedLeftOut", { count: unpriced }) : "", "total"),
          ]
        : [number(0, "totalCount"), blank("total"), blank("total"), number(0, "totalAmount")],
    footer,
  );

  const detail = table(
    t("detailSheet"),
    DETAIL_COLUMNS,
    (key) => t(`detailColumns.${key}` as "detailColumns.part"),
    band,
    report.parts.map((part, i) => [
      number(i + 1, "cellCentre"),
      text(formatDateDigits(part.signedAt), "cellCentre"),
      text(part.branchName),
      text(part.plate ?? t("workshopUse"), "cellCentre"),
      text(
        [part.visitNumber == null ? null : formatVisitNumber(part.visitNumber), part.workTitle]
          .filter(Boolean)
          .join(" · "),
      ),
      text(part.partName),
      number(part.quantity, "cellCount"),
      part.unitSatang == null ? blank("cellAmount") : number(baht(part.unitSatang), "cellAmount"),
      part.totalSatang == null ? blank("cellAmount") : number(baht(part.totalSatang), "cellAmount"),
      text(part.mechanicName),
      text(part.storekeeperName),
      text(partNote(part)),
    ]),
    6,
    (first, last) =>
      report.parts.length
        ? [
            sumCell(DETAIL_COLUMNS, "quantity", first, last, totalQuantity, "totalCount"),
            blank("total"),
            sumCell(DETAIL_COLUMNS, "amount", first, last, baht(totalSatang), "totalAmount"),
            blank("total"),
            blank("total"),
            text(unpriced ? t("unpricedLeftOut", { count: unpriced }) : "", "total"),
          ]
        : [number(0, "totalCount"), blank("total"), number(0, "totalAmount")],
    footer,
  );

  return workbook([summary, detail]);
}

/** "parts-2026-12-01_2026-12-08.xlsx". */
export const partsFileName = (from: string, to: string) => `parts-${from}_${to}.xlsx`;
