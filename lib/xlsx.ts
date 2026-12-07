/**
 * Excel (.xlsx) files, written by hand: an .xlsx is a zip of a few XML files,
 * and sheets of text, counts and amounts need nothing more. The zip is
 * stored, not compressed, which every spreadsheet program reads.
 *
 * Text cells are inline strings, so Thai needs no shared-string table. Every
 * cell is in Tahoma, a font with Thai that Windows and macOS both have.
 *
 * Two ways in:
 * - xlsx(): one plain sheet, a bold heading row then the rows (the office's
 *   file, lib/office-file.ts).
 * - workbook(): several sheets with styles, merged cells, a frozen header,
 *   filters, totals as formulas, and print settings (the parts file,
 *   lib/parts-file.ts).
 */

/** A cell of xlsx(): text, an amount in baht, or nothing. */
export type Cell = string | { amount: number } | null;

/** The styles a workbook() cell can take. Each is one entry of STYLES below. */
export const STYLE = {
  plain: 0,
  amount: 1,
  heading: 2,
  /** The yellow title band: large and bold. */
  title: 3,
  /** The yellow band's second line. */
  subtitle: 4,
  /** A table's column headings: bold on grey, boxed, centred, wrapped. */
  header: 5,
  /** A table cell: boxed text that wraps. */
  cell: 6,
  /** A table cell, centred: a row number, a date, a plate. */
  cellCentre: 7,
  /** A count of pieces: "1,234". */
  cellCount: 8,
  /** Baht with satang: "1,234.50". */
  cellAmount: 9,
  /** The yellow totals row: its label. */
  total: 10,
  totalCount: 11,
  totalAmount: 12,
  /** A table that has no rows says so, in grey. */
  none: 13,
} as const;

export type StyleName = keyof typeof STYLE;

/** A cell of workbook(). A formula carries its value too, for programs that do not calculate. */
export type SheetCell =
  | null
  | { text: string; style?: StyleName }
  | { number: number; style?: StyleName }
  | { formula: string; value: number; style?: StyleName }
  /** Nothing in it, but boxed or coloured like its neighbours. */
  | { style: StyleName };

export type Sheet = {
  /** At most 31 characters; Excel's forbidden characters become spaces. */
  name: string;
  /** Row 1 first. */
  rows: SheetCell[][];
  /** Column widths in characters. */
  widths?: number[];
  /** Row heights in points, by 1-based row number. */
  heights?: Record<number, number>;
  /** Merged ranges, "A1:F1". */
  merges?: string[];
  /** Rows kept in view when scrolling, counted from the top. */
  frozenRows?: number;
  /** The range with a filter button on each column: "A3:L20", its first row the headings. */
  filter?: string;
  /** Print settings: landscape A4, one page wide, these rows repeated on every page. */
  print?: { titleRows: number; footerLeft?: string };
};

const escapeXml = (text: string) =>
  // Characters XML 1.0 does not allow at all are dropped.
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

/** "A", "B", ... "Z", "AA". */
export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

/** A sheet's name as Excel accepts it. */
export const sheetName = (name: string) => name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new Error("a number in a sheet must be finite");
  return value;
}

function cellXml(cell: SheetCell, ref: string): string {
  if (cell == null) return "";
  const style = cell.style ? STYLE[cell.style] : 0;
  const s = style ? ` s="${style}"` : "";
  if ("text" in cell) {
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.text)}</t></is></c>`;
  }
  if ("formula" in cell) {
    return `<c r="${ref}"${s}><f>${escapeXml(cell.formula)}</f><v>${finite(cell.value)}</v></c>`;
  }
  if ("number" in cell) return `<c r="${ref}"${s}><v>${finite(cell.number)}</v></c>`;
  return `<c r="${ref}"${s}/>`;
}

function sheetXml(sheet: Sheet): string {
  const body = sheet.rows
    .map((row, r) => {
      const n = r + 1;
      const cells = row.map((cell, c) => cellXml(cell, `${columnName(c)}${n}`)).join("");
      const height = sheet.heights?.[n];
      const ht = height ? ` ht="${height}" customHeight="1"` : "";
      return `<row r="${n}"${ht}>${cells}</row>`;
    })
    .join("");
  const widths = sheet.widths ?? [];
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const frozen = sheet.frozenRows ?? 0;
  const pane = frozen
    ? `<pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" activePane="bottomLeft" state="frozen"/>` +
      `<selection pane="bottomLeft" activeCell="A${frozen + 1}" sqref="A${frozen + 1}"/>`
    : "";
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
    : "";
  const print = sheet.print;
  // The elements must come in the order the schema gives them.
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    (print ? `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` : "") +
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="18"/>` +
    (cols ? `<cols>${cols}</cols>` : "") +
    `<sheetData>${body}</sheetData>` +
    (sheet.filter ? `<autoFilter ref="${sheet.filter}"/>` : "") +
    merges +
    (print
      ? `<printOptions horizontalCentered="1"/>` +
        `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>` +
        // paperSize 9 is A4. One page wide, as many pages tall as it takes.
        `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
        `<headerFooter><oddFooter>${escapeXml(
          `${print.footerLeft ? `&L${print.footerLeft.replace(/&/g, "&&")}` : ""}&R&P / &N`,
        )}</oddFooter></headerFooter>`
      : "") +
    `</worksheet>`
  );
}

const FONT = `<name val="Tahoma"/><family val="2"/><charset val="222"/>`;

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="4">` +
  `<font><sz val="11"/>${FONT}</font>` +
  `<font><b/><sz val="11"/>${FONT}</font>` +
  `<font><b/><sz val="15"/>${FONT}</font>` +
  `<font><i/><sz val="11"/><color rgb="FF7F7F7F"/>${FONT}</font>` +
  `</fonts>` +
  `<fills count="4">` +
  `<fill><patternFill patternType="none"/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill>` +
  // The yellow the owner's own sheets use for the title and the totals.
  `<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>` +
  `</fills>` +
  `<borders count="2">` +
  `<border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border>${["left", "right", "top", "bottom"].map((side) => `<${side} style="thin"><color rgb="FF808080"/></${side}>`).join("")}<diagonal/></border>` +
  `</borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="14">` +
  // 0 plain, 1 amount, 2 heading: the office file's three.
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  // 3 title, 4 subtitle: the yellow band.
  `<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>` +
  `<xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>` +
  // 5 header.
  `<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
  // 6 cell, 7 cellCentre, 8 cellCount, 9 cellAmount.
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>` +
  `<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>` +
  `<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>` +
  // 10 total, 11 totalCount, 12 totalAmount: yellow and bold.
  `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>` +
  `<xf numFmtId="3" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
  `<xf numFmtId="4" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
  // 13 none.
  `<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

/** "'สรุป'!$A$3:$F$10" from "A3:F10". */
function absolute(name: string, ref: string): string {
  const quoted = `'${name.replace(/'/g, "''")}'`;
  return `${quoted}!${ref
    .split(":")
    .map((at) => at.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2"))
    .join(":")}`;
}

function packageFiles(sheets: Sheet[]): [string, string][] {
  const names = sheets.map((sheet) => sheetName(sheet.name));
  const defined = sheets.flatMap((sheet, i) => [
    ...(sheet.filter
      ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapeXml(absolute(names[i]!, sheet.filter))}</definedName>`]
      : []),
    ...(sheet.print
      ? [
          `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapeXml(
            `'${names[i]!.replace(/'/g, "''")}'!$1:$${sheet.print.titleRows}`,
          )}</definedName>`,
        ]
      : []),
  ]);
  return [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join("") +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `</Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets>${names.map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
        (defined.length ? `<definedNames>${defined.join("")}</definedNames>` : "") +
        // Formulas are worked out again when the file opens.
        `<calcPr calcId="191029" fullCalcOnLoad="1"/>` +
        `</workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join("") +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ...sheets.map((sheet, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheet)]),
  ];
}

// ---------------------------------------------------------------------- zip

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A zip of stored (uncompressed) files, names in UTF-8. */
export function zipStored(files: [string, Uint8Array][]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  // 1980-01-01 00:00, the zip epoch: the file is the same whenever it is made.
  const time = 0;
  const date = (0 << 9) | (1 << 5) | 1;
  for (const [name, data] of files) {
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // names are UTF-8
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    locals.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A workbook of one sheet or more, in the order given. */
export function workbook(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  if (sheets.length === 0) throw new Error("a workbook needs a sheet");
  const encoder = new TextEncoder();
  return zipStored(packageFiles(sheets).map(([name, text]) => [name, encoder.encode(text)]));
}

/**
 * One plain sheet: a bold heading row, kept in view, then the rows. `widths`
 * are column widths in characters, optional.
 */
export function xlsx(name: string, headings: string[], rows: Cell[][], widths: number[] = []): Uint8Array<ArrayBuffer> {
  const plain = (cell: Cell): SheetCell =>
    cell == null ? null : typeof cell === "string" ? { text: cell } : { number: cell.amount, style: "amount" };
  return workbook([
    {
      name,
      rows: [headings.map((text) => ({ text, style: "heading" as const })), ...rows.map((row) => row.map(plain))],
      widths,
      frozenRows: 1,
    },
  ]);
}

export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
