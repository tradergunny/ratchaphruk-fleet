import { inflateRawSync } from "node:zlib";

/**
 * Reading an Excel file (.xlsx or .xlsm) someone else made: the first sheet,
 * as rows of text. The owner's list of cars arrives this way
 * (lib/fleet-import.ts). lib/xlsx.ts is the other direction, the files we
 * write.
 *
 * Only cell text is read. A macro in an .xlsm is never opened or run, and
 * styles, formulas and other sheets are ignored. A number comes back as its
 * digits and a date as Excel's day count, so a column that must be a date is
 * better sent as text.
 */

export class XlsxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XlsxReadError";
  }
}

/** No part of a list of cars is anywhere near this; a larger one is refused. */
const MAX_PART_BYTES = 64 * 1024 * 1024;

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** The files inside a zip, by name, each unpacked when asked for. */
function zipEntries(zip: Uint8Array): Map<string, () => Uint8Array> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // The directory is at the end; its closing record is found from the back.
  let end = zip.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new XlsxReadError("this is not an Excel file");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);

  const entries = new Map<string, () => Uint8Array>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > zip.byteLength || view.getUint32(at, true) !== 0x02014b50) {
      throw new XlsxReadError("the Excel file is damaged");
    }
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decode(zip.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, () => {
      if (size > MAX_PART_BYTES) throw new XlsxReadError(`${name} is too large to read`);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = zip.subarray(start, start + packed);
      if (method === 0) return raw;
      if (method !== 8) throw new XlsxReadError(`${name} is packed in a way we cannot read`);
      return inflateRawSync(raw, { maxOutputLength: MAX_PART_BYTES });
    });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const unescape = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(\w+));/g, (whole, dec?: string, hex?: string, named?: string) => {
    if (dec) return String.fromCodePoint(Number(dec));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return ENTITIES[named!] ?? whole;
  });

/** The text of every <t> in a piece of XML, joined: one string's runs. */
const textOf = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
    .map((match) => unescape(match[1]!))
    .join("");

/** "C" → 2, "AA" → 26. */
function columnIndex(ref: string): number {
  let index = 0;
  for (const letter of /^[A-Z]+/.exec(ref)?.[0] ?? "A") index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/**
 * The first sheet's rows, top to bottom. rows[0] is Excel's row 1, and an
 * empty Excel row is an empty array, so a row's place is its row number.
 */
export function readFirstSheet(file: Uint8Array): string[][] {
  const entries = zipEntries(file);
  const part = (name: string) => {
    const open = entries.get(name);
    return open ? decode(open()) : null;
  };

  const workbook = part("xl/workbook.xml");
  if (!workbook) throw new XlsxReadError("this is not an Excel file");
  // The first sheet named in the workbook, found through its relationship.
  const relId = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  const rels = part("xl/_rels/workbook.xml.rels") ?? "";
  const relationship = relId
    ? [...rels.matchAll(/<Relationship\b[^>]*>/g)].find((match) => match[0].includes(`Id="${relId}"`))?.[0]
    : undefined;
  const target = relationship ? /\bTarget="([^"]+)"/.exec(relationship)?.[1] : undefined;
  const sheetName = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml";
  const sheet = part(sheetName);
  if (!sheet) throw new XlsxReadError("the Excel file has no sheet to read");

  const shared = [...(part("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map(
    (match) => textOf(match[1] ?? ""),
  );

  const rows: string[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const number = Number(/\br="(\d+)"/.exec(rowMatch[1]!)?.[1] ?? rows.length + 1);
    while (rows.length < number) rows.push([]);
    const row = rows[number - 1]!;
    for (const cell of (rowMatch[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = cell[1]!;
      const inner = cell[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attributes)?.[1];
      const at = ref ? columnIndex(ref) : row.length;
      const type = /\bt="(\w+)"/.exec(attributes)?.[1];
      const value = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let text = "";
      if (type === "inlineStr") text = textOf(inner);
      else if (type === "s") text = value != null ? (shared[Number(value)] ?? "") : "";
      else if (value != null) text = unescape(value);
      while (row.length < at) row.push("");
      row[at] = text;
    }
  }
  return rows;
}
