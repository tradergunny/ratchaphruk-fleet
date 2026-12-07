import { inflateRawSync } from "node:zlib";
import { expect } from "vitest";
import { crc32 } from "@/lib/xlsx";

/** The text of one file inside a zip, its checksum checked. */
export function unzipText(zip: Uint8Array, name: string): string {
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

const unescape = (text: string) =>
  text.replace(/&(amp|lt|gt|quot);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[e]!);

export type ReadCell = { style: number; text?: string; value?: number; formula?: string };

/** A sheet's cells by reference ("A1"), read back from its XML. */
export function readCells(sheetXml: string): Map<string, ReadCell> {
  const cells = new Map<string, ReadCell>();
  for (const match of sheetXml.matchAll(/<c r="([A-Z]+\d+)"(?: s="(\d+)")?(?: t="inlineStr")?(?:\/>|>(.*?)<\/c>)/g)) {
    const [, ref, style, inner = ""] = match;
    const text = /<t[^>]*>(.*?)<\/t>/.exec(inner)?.[1];
    const value = /<v>(.*?)<\/v>/.exec(inner)?.[1];
    const formula = /<f>(.*?)<\/f>/.exec(inner)?.[1];
    cells.set(ref!, {
      style: Number(style ?? 0),
      ...(text != null ? { text: unescape(text) } : {}),
      ...(value != null ? { value: Number(value) } : {}),
      ...(formula != null ? { formula: unescape(formula) } : {}),
    });
  }
  return cells;
}

/** How many rows a sheet has. */
export const rowCount = (sheetXml: string) => sheetXml.match(/<row /g)?.length ?? 0;
