import { forStaff, type Actor, type StaffDb } from "@/lib/access";
import {
  changeContractHolder,
  checkCarInput,
  checkCooperativeName,
  checkPerson,
  createCar,
  createCooperative,
  type CarError,
} from "@/lib/cars";
import { parseDateInput, todayInput } from "@/lib/dates";
import { isValidPhone, normalizePhone, normalizePlate } from "@/lib/normalize";

/**
 * Copying the workshop's own list of cars into ours (issue 22; decisions 5,
 * 6 and 36; M9 Step 2). Their program stays the official record: we read a
 * file exported from it and never write back.
 *
 * A file is CSV, one car per row: its plate, province, Cooperative, and its
 * Contract Holder with phone and the day the contract started. The columns
 * are provisional until we see the workshop's real export, so each has a few
 * Thai and English names (IMPORT_COLUMNS).
 *
 * The rules:
 * - Running the same file twice changes nothing the second time.
 * - A car not yet known is added, and a Cooperative not yet known is added.
 * - A different Contract Holder ends the old contract period, which is kept
 *   with its dates, and starts a new one (lib/cars.ts changeContractHolder).
 *   A blank holder says nothing: it never ends a contract.
 * - Visits are never touched: a closed Visit keeps the name it charged, and
 *   a Clerk's correction stays a Contract Mismatch for the office.
 * - A plate that appears twice in one file (ignoring spacing and province)
 *   is rejected on every row it appears, and reported.
 * - Every row ends up in the report: created, changed, unchanged or rejected
 *   with the reason. A bad row never stops the rest.
 * - With dryRun, the report says what would happen and nothing is written.
 *   Every row is checked in full before anything is read or written, the
 *   same way in both modes, so a dry run rejects exactly what a real run
 *   would.
 * - A rejected row writes nothing: the Contract Holder, the only change
 *   that can still be refused after those checks, is changed first.
 */

/** The columns we read, each with the names a header may use. */
export const IMPORT_COLUMNS = {
  plate: ["plate", "ทะเบียน", "ทะเบียนรถ"],
  province: ["province", "จังหวัด"],
  cooperative: ["cooperative", "สหกรณ์"],
  holderName: ["holder_name", "contract_holder", "ผู้ถือสัญญา", "ชื่อผู้ถือสัญญา"],
  holderPhone: ["holder_phone", "phone", "เบอร์โทร", "โทรศัพท์"],
  holderSince: ["holder_since", "contract_start", "วันเริ่มสัญญา"],
} as const;

type Column = keyof typeof IMPORT_COLUMNS;

export type ImportRow = { line: number } & Record<Column, string>;

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFileError";
  }
}

// ----------------------------------------------------------------- reading

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes, a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw new ImportFileError("the file ends inside a quoted field");
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * The rows of a cars file, keyed by our column names. The first row is the
 * header. A file without a plate column is refused whole; blank rows are
 * skipped. `line` is the row's line in the file, for the report.
 */
export function readCarsFile(text: string): { rows: ImportRow[]; unknownColumns: string[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) throw new ImportFileError("the file is empty");
  const names = header.map((name) => name.trim().toLowerCase());
  const index = {} as Record<Column, number>;
  for (const [column, aliases] of Object.entries(IMPORT_COLUMNS) as [Column, readonly string[]][]) {
    index[column] = names.findIndex((name) => aliases.includes(name));
  }
  if (index.plate < 0) {
    throw new ImportFileError(`no plate column: the header needs one of ${IMPORT_COLUMNS.plate.join(", ")}`);
  }
  const known = new Set(Object.values(index).filter((at) => at >= 0));
  const unknownColumns = header.filter((_, at) => !known.has(at) && header[at]!.trim() !== "");
  const rows: ImportRow[] = [];
  body.forEach((cells, at) => {
    if (cells.every((cell) => cell.trim() === "")) return;
    const cell = (column: Column) => (index[column] >= 0 ? (cells[index[column]] ?? "").trim() : "");
    rows.push({
      line: at + 2,
      plate: cell("plate"),
      province: cell("province"),
      cooperative: cell("cooperative"),
      holderName: cell("holderName"),
      holderPhone: cell("holderPhone"),
      holderSince: cell("holderSince"),
    });
  });
  return { rows, unknownColumns };
}

/**
 * "2026-01-05", "5/1/2026" or "5/1/2569" (day first; a year after 2400 is
 * the Buddhist era) → that calendar day, or null.
 */
export function parseImportDate(value: string): Date | null {
  const iso = parseDateInput(value);
  if (iso) return iso;
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (!match) return null;
  const year = Number(match[3]) > 2400 ? Number(match[3]) - 543 : Number(match[3]);
  const pad = (n: string) => n.padStart(2, "0");
  return parseDateInput(`${year}-${pad(match[2]!)}-${pad(match[1]!)}`);
}

// ---------------------------------------------------------------- applying

export type RowOutcome =
  | { line: number; plate: string; result: "created" | "changed"; what: string[] }
  | { line: number; plate: string; result: "unchanged" }
  | { line: number; plate: string; result: "rejected"; reason: string };

export type ImportReport = {
  dryRun: boolean;
  rows: RowOutcome[];
  /** Cooperatives added (or that would be) because a row named one we did not know. */
  cooperativesCreated: string[];
  unknownColumns: string[];
  counts: Record<RowOutcome["result"], number>;
};

/**
 * The client the import writes through. Nobody is signed in when it runs, so
 * it acts as the Workshop's Manager would: every Branch, every car, and still
 * no secret ever returned (lib/access.ts). That is the narrowest client the
 * work needs; forWorkshop() alone would also skip the role checks.
 */
export function importerDb(workshopId: string): StaffDb {
  const actor: Actor = { workshopId, branchId: null, role: "MANAGER" };
  return forStaff(actor);
}

const same = (a: string, b: string) => squash(a).toLowerCase() === squash(b).toLowerCase();
const squash = (input: string) => input.trim().replace(/\s+/g, " ");

const CAR_ERRORS: Partial<Record<CarError, string>> = {
  required: "a required value is missing",
  nameTooLong: "a name is too long",
  plateTooLong: "the plate is too long",
  provinceTooLong: "the province is too long",
  invalidPhone: "the phone is not a phone number",
  startsBeforeCurrent: "the contract starts before the current Contract Holder's",
};
const carError = (error: CarError) => CAR_ERRORS[error] ?? error;

/** Copy the rows of one file into the Workshop. See the rules above. */
export async function importCars(
  db: StaffDb,
  workshopId: string,
  file: { rows: ImportRow[]; unknownColumns?: string[] },
  options: { dryRun?: boolean; today?: string } = {},
): Promise<ImportReport> {
  const dryRun = options.dryRun ?? false;
  const today = parseDateInput(options.today ?? todayInput())!;
  const outcomes: RowOutcome[] = [];
  const cooperativesCreated: string[] = [];
  const cooperativeIds = new Map<string, string | null>();

  // A plate twice in one file: we cannot tell which row is right.
  const seen = new Map<string, number[]>();
  for (const row of file.rows) {
    const plate = normalizePlate(row.plate);
    if (plate) seen.set(plate, [...(seen.get(plate) ?? []), row.line]);
  }

  /** The Cooperative's id, adding it unless this is a dry run (null then). */
  async function cooperativeFor(name: string): Promise<{ id: string | null } | { error: string }> {
    const key = squash(name).toLowerCase();
    if (cooperativeIds.has(key)) return { id: cooperativeIds.get(key)! };
    const found = await db.cooperative.findMany({ select: { id: true, name: true } });
    const match = found.find((coop) => same(coop.name, name));
    if (match) {
      cooperativeIds.set(key, match.id);
      return { id: match.id };
    }
    if (dryRun) {
      cooperativeIds.set(key, null);
      cooperativesCreated.push(squash(name));
      return { id: null };
    }
    const made = await createCooperative(db, workshopId, name);
    if (!made.ok) return { error: carError(made.error) };
    cooperativeIds.set(key, made.id);
    cooperativesCreated.push(squash(name));
    return { id: made.id };
  }

  for (const row of file.rows) {
    const plate = normalizePlate(row.plate);
    const reject = (reason: string) => outcomes.push({ line: row.line, plate: plate || row.plate, result: "rejected", reason });

    if (!plate) {
      reject("no plate");
      continue;
    }
    const lines = seen.get(plate)!;
    if (lines.length > 1) {
      reject(`the plate appears on more than one row (lines ${lines.join(", ")})`);
      continue;
    }
    const since = row.holderSince ? parseImportDate(row.holderSince) : null;
    if (row.holderSince && !since) {
      reject(`the contract start "${row.holderSince}" is not a date`);
      continue;
    }
    const phone = row.holderPhone ? normalizePhone(row.holderPhone) : "";
    if (phone && !isValidPhone(phone)) {
      reject("the phone is not a phone number");
      continue;
    }
    if (row.holderPhone && !row.holderName) {
      reject("a phone without the Contract Holder's name");
      continue;
    }
    const person = { name: row.holderName, phone: row.holderPhone };
    const invalid =
      checkCarInput({ plate, province: row.province }) ??
      (row.cooperative ? checkCooperativeName(row.cooperative) : null) ??
      (row.holderName ? checkPerson(person) : null);
    if (invalid) {
      reject(carError(invalid));
      continue;
    }

    const car = await db.car.findFirst({
      where: { plate },
      select: {
        id: true,
        province: true,
        cooperativeId: true,
        contractPeriods: {
          where: { endsOn: null },
          select: { startsOn: true, driver: { select: { id: true, name: true, phone: true } } },
        },
      },
    });

    // ------------------------------------------------------------ a new car
    if (!car) {
      if (!row.cooperative) {
        reject("a new car needs its Cooperative");
        continue;
      }
      const coop = await cooperativeFor(row.cooperative);
      if ("error" in coop) {
        reject(coop.error);
        continue;
      }
      const what = ["car added"];
      if (row.holderName) what.push(`Contract Holder ${squash(row.holderName)}`);
      if (!dryRun) {
        const made = await createCar(db, workshopId, { plate, province: row.province, cooperativeId: coop.id! });
        if (!made.ok) {
          reject(carError(made.error));
          continue;
        }
        if (row.holderName) {
          const held = await changeContractHolder(db, workshopId, made.id, person, since ?? today);
          if (!held.ok) {
            outcomes.push({ line: row.line, plate, result: "created", what: [...what.slice(0, 1), `holder not set: ${carError(held.error)}`] });
            continue;
          }
        }
      }
      outcomes.push({ line: row.line, plate, result: "created", what });
      continue;
    }

    // ------------------------------------------------------- a car we know
    const current = car.contractPeriods[0] ?? null;
    const holderChanges = row.holderName && (!current || !same(current.driver.name, row.holderName));
    const startsOn = since ?? today;
    if (holderChanges && current && startsOn < current.startsOn) {
      reject(carError("startsBeforeCurrent"));
      continue;
    }

    const what: string[] = [];
    const data: { cooperativeId?: string; province?: string } = {};
    if (row.cooperative) {
      const coop = await cooperativeFor(row.cooperative);
      if ("error" in coop) {
        reject(coop.error);
        continue;
      }
      if (coop.id !== car.cooperativeId) {
        what.push(`Cooperative → ${squash(row.cooperative)}`);
        if (coop.id) data.cooperativeId = coop.id;
      }
    }
    if (row.province && !same(row.province, car.province ?? "")) {
      what.push(`province → ${squash(row.province)}`);
      data.province = squash(row.province);
    }
    const phoneChanges = !holderChanges && current && phone && phone !== (current.driver.phone ?? "");
    if (holderChanges) what.push(`Contract Holder → ${squash(row.holderName)}`);
    if (phoneChanges) what.push("Contract Holder's phone");

    if (what.length === 0) {
      outcomes.push({ line: row.line, plate, result: "unchanged" });
      continue;
    }
    if (!dryRun) {
      // The holder first: if it is refused (someone changed it a moment
      // ago), the row is rejected with nothing else written.
      if (holderChanges) {
        const held = await changeContractHolder(db, workshopId, car.id, person, startsOn);
        if (!held.ok) {
          reject(carError(held.error));
          continue;
        }
      }
      if (Object.keys(data).length > 0) await db.car.update({ where: { id: car.id }, data });
      if (phoneChanges) await db.driver.update({ where: { id: current!.driver.id }, data: { phone } });
    }
    outcomes.push({ line: row.line, plate, result: "changed", what });
  }

  const counts = { created: 0, changed: 0, unchanged: 0, rejected: 0 };
  for (const outcome of outcomes) counts[outcome.result]++;
  return { dryRun, rows: outcomes, cooperativesCreated, unknownColumns: file.unknownColumns ?? [], counts };
}

/** The report as plain lines, for the command line. */
export function formatReport(report: ImportReport): string {
  const lines = [
    report.dryRun ? "DRY RUN: nothing was written." : "Imported.",
    `created ${report.counts.created} · changed ${report.counts.changed} · unchanged ${report.counts.unchanged} · rejected ${report.counts.rejected}`,
  ];
  if (report.cooperativesCreated.length) lines.push(`Cooperatives added: ${report.cooperativesCreated.join(", ")}`);
  if (report.unknownColumns.length) lines.push(`Columns ignored: ${report.unknownColumns.join(", ")}`);
  for (const row of report.rows) {
    if (row.result === "unchanged") continue;
    const detail = row.result === "rejected" ? row.reason : row.what.join("; ");
    lines.push(`  line ${row.line}  ${row.plate}  ${row.result}: ${detail}`);
  }
  return lines.join("\n");
}
