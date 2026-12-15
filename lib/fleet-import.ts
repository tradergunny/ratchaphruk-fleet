import { forStaff, type Actor, type StaffDb } from "@/lib/access";
import {
  changeContractHolder,
  checkCarInput,
  checkCooperativeName,
  checkPerson,
  createCar,
  createCooperative,
  type CarDetails,
  type CarError,
} from "@/lib/cars";
import { parseDateInput, todayInput } from "@/lib/dates";
import { isValidPhone, normalizePhone, normalizePlate } from "@/lib/normalize";

/**
 * Copying the workshop's own list of cars into ours (issue 22; decisions 5,
 * 6 and 36; M9 Step 2). Their program stays the official record: we read a
 * file exported from it and never write back.
 *
 * A file is one car per row, as CSV or as the owner's own Excel list
 * (lib/read-xlsx.ts): its plate, province, Cooperative, and its Renter with
 * phone and the day the contract started, and what the owner's list says
 * about the car itself: chassis number, maker, model, fuel, Portfolio and
 * Rental status (M9 decisions 42 to 47). Each column has a few Thai and
 * English names (IMPORT_COLUMNS); the owner's list heads the Renter
 * ชื่อคนขับ and the Rental status สถานะรถ.
 *
 * The rules:
 * - Running the same file twice changes nothing the second time.
 * - A car not yet known is added, and a Cooperative not yet known is added.
 * - A different Renter ends the old contract period, which is kept with its
 *   dates, and starts a new one (lib/cars.ts changeContractHolder). A blank
 *   name says nothing: it never ends a contract. Nor does a blank cell of
 *   any other column: it leaves what we hold as it is.
 * - A name on a car whose Rental status is คืนรถ or รถยึด is not its Renter
 *   and is left out (decision 43).
 * - A phone that is not a phone number is left out and counted; its Renter
 *   is still read.
 * - withoutPeople leaves every name, phone and contract date in the file
 *   unread: the cars go in before the data permission is signed (decision
 *   45, issue 35).
 * - Visits are never touched: a closed Visit keeps the name it charged, and
 *   a Clerk's correction stays a Contract Mismatch for the office.
 * - A plate that appears twice in one file (ignoring spacing): rows that
 *   say the same thing count once, and the rest are reported as repeats.
 *   Rows that disagree are rejected on every row, and reported, since we
 *   cannot tell which is right (decision 45).
 * - A row with a value under a column that has no heading is rejected: its
 *   cells have slipped sideways, so nothing in it can be trusted.
 * - Every car in the file is stamped with the day of the list, so a car's
 *   page can say how old its details are (decision 47). The stamp alone
 *   does not make a row "changed".
 * - Every row ends up in the report: created, changed, unchanged or rejected
 *   with the reason. A bad row never stops the rest.
 * - With dryRun, the report says what would happen and nothing is written.
 *   Every row is checked in full before anything is read or written, the
 *   same way in both modes, so a dry run rejects exactly what a real run
 *   would.
 * - A rejected row writes nothing: the Renter, the only change
 *   that can still be refused after those checks, is changed first.
 */

/** The columns we read, each with the names a header may use. */
export const IMPORT_COLUMNS = {
  plate: ["plate", "ทะเบียน", "ทะเบียนรถ"],
  province: ["province", "จังหวัด"],
  cooperative: ["cooperative", "สหกรณ์"],
  holderName: ["holder_name", "contract_holder", "renter", "ผู้ถือสัญญา", "ชื่อผู้ถือสัญญา", "ผู้เช่า", "ชื่อผู้เช่า", "ชื่อคนขับ"],
  holderPhone: ["holder_phone", "phone", "เบอร์โทร", "โทรศัพท์"],
  holderSince: ["holder_since", "contract_start", "วันเริ่มสัญญา"],
  chassis: ["chassis", "chassis_number", "เลขเชสซี", "เลขตัวถัง"],
  brand: ["brand", "make", "ยี่ห้อ"],
  model: ["model", "รุ่นรถ", "รุ่น"],
  fuel: ["fuel", "เชื้อเพลิง"],
  portfolio: ["portfolio", "พอร์ต"],
  // The owner's list heads Rental status สถานะรถ (CONTEXT.md: Rental status).
  rentalStatus: ["rental_status", "สถานะเช่า", "สถานะรถ"],
} as const;

/** The columns that name a person: left unread by withoutPeople. */
const PEOPLE_COLUMNS = ["holderName", "holderPhone", "holderSince"] as const satisfies readonly Column[];

/** What the list says about the car itself, and the Car field each is kept in. */
const DETAIL_FIELDS = {
  chassis: "chassisNumber",
  brand: "brand",
  model: "model",
  fuel: "fuel",
  portfolio: "portfolio",
  rentalStatus: "rentalStatus",
} as const satisfies Partial<Record<Column, keyof CarDetails>>;
type DetailColumn = keyof typeof DETAIL_FIELDS;
const DETAIL_COLUMNS = Object.keys(DETAIL_FIELDS) as DetailColumn[];
const DETAIL_NAMES: Record<DetailColumn, string> = {
  chassis: "chassis number",
  brand: "brand",
  model: "model",
  fuel: "fuel",
  portfolio: "Portfolio",
  rentalStatus: "Rental status",
};
const MAX_DETAIL = 80;

/** Rental statuses under which a name in the list is not the car's Renter (decision 43). */
const NOT_RENTED = ["คืนรถ", "รถยึด"];

/** The heading row is looked for this far down: the owner's list opens with a title. */
const HEADER_SEARCH_ROWS = 10;

type Column = keyof typeof IMPORT_COLUMNS;

export type ImportRow = { line: number; /** A value sits under a column with no heading. */ misaligned?: boolean } & Record<Column, string>;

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
 * The rows of a cars file, keyed by our column names. The heading row is the
 * first of the top few rows that has a plate column, so a title above it is
 * skipped. A file without a plate column is refused whole; blank rows are
 * skipped. `line` is the row's line in the file, for the report.
 */
export function readCarsTable(
  table: string[][],
  options: { withoutPeople?: boolean } = {},
): { rows: ImportRow[]; unknownColumns: string[]; withoutPeople: boolean } {
  const clean = (name: string) => name.trim().toLowerCase();
  const blank = (cells: string[]) => cells.every((cell) => cell.trim() === "");
  if (table.every(blank)) throw new ImportFileError("the file is empty");
  const plateNames: readonly string[] = IMPORT_COLUMNS.plate;
  const headerAt = table.slice(0, HEADER_SEARCH_ROWS).findIndex((cells) => cells.some((cell) => plateNames.includes(clean(cell))));
  if (headerAt < 0) {
    throw new ImportFileError(`no plate column: the header needs one of ${IMPORT_COLUMNS.plate.join(", ")}`);
  }
  const header = table[headerAt]!;
  const names = header.map(clean);
  const index = {} as Record<Column, number>;
  for (const [column, aliases] of Object.entries(IMPORT_COLUMNS) as [Column, readonly string[]][]) {
    index[column] = names.findIndex((name) => aliases.includes(name));
  }
  const withoutPeople = options.withoutPeople ?? false;
  const people: readonly Column[] = PEOPLE_COLUMNS;
  const known = new Set(Object.values(index).filter((at) => at >= 0));
  const unknownColumns = header.filter((name, at) => !known.has(at) && name.trim() !== "").map((name) => name.trim());
  const rows: ImportRow[] = [];
  table.slice(headerAt + 1).forEach((cells, at) => {
    if (blank(cells)) return;
    const cell = (column: Column) =>
      index[column] >= 0 && !(withoutPeople && people.includes(column)) ? (cells[index[column]] ?? "").trim() : "";
    const row = { line: headerAt + at + 2 } as ImportRow;
    for (const column of Object.keys(IMPORT_COLUMNS) as Column[]) row[column] = cell(column);
    if (cells.some((value, col) => value.trim() !== "" && (names[col] ?? "") === "")) row.misaligned = true;
    rows.push(row);
  });
  return { rows, unknownColumns, withoutPeople };
}

/** A CSV cars file: see readCarsTable(). */
export function readCarsFile(text: string, options: { withoutPeople?: boolean } = {}) {
  return readCarsTable(parseCsv(text), options);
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
  /** Says the same as an earlier row of the same plate: counted once, there. */
  | { line: number; plate: string; result: "repeated"; firstLine: number }
  | { line: number; plate: string; result: "rejected"; reason: string };

export type ImportReport = {
  dryRun: boolean;
  rows: RowOutcome[];
  /** Cooperatives added (or that would be) because a row named one we did not know. */
  cooperativesCreated: string[];
  unknownColumns: string[];
  /** Names, phones and contract dates were left unread (decision 45). */
  withoutPeople: boolean;
  /** Names left out because the car's Rental status says it is not rented (decision 43). */
  namesNotRented: number;
  /** Phones left out because they are not phone numbers; the name was still read. */
  phonesUnread: number;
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
  startsBeforeCurrent: "the contract starts before the current Renter's",
};
const carError = (error: CarError) => CAR_ERRORS[error] ?? error;

/** Copy the rows of one file into the Workshop. See the rules above. */
export async function importCars(
  db: StaffDb,
  workshopId: string,
  file: { rows: ImportRow[]; unknownColumns?: string[]; withoutPeople?: boolean },
  options: { dryRun?: boolean; today?: string; /** The day of the list, when it is not today's. */ listDay?: string } = {},
): Promise<ImportReport> {
  const dryRun = options.dryRun ?? false;
  const today = parseDateInput(options.today ?? todayInput())!;
  const listDay = options.listDay ? parseDateInput(options.listDay) : today;
  if (!listDay) throw new ImportFileError(`the day of the list "${options.listDay}" is not a date (use 2026-12-31)`);
  let namesNotRented = 0;
  let phonesUnread = 0;
  const inList: string[] = [];
  const outcomes: RowOutcome[] = [];
  const cooperativesCreated: string[] = [];
  const cooperativeIds = new Map<string, string | null>();

  // A plate twice in one file. Rows that say the same thing count once;
  // when they disagree we cannot tell which row is right.
  const said = (row: ImportRow) =>
    (Object.keys(IMPORT_COLUMNS) as Column[])
      .map((column) => (column === "plate" ? normalizePlate(row.plate) : squash(row[column]).toLowerCase()))
      .join("\u0000");
  const seen = new Map<string, ImportRow[]>();
  for (const row of file.rows) {
    const plate = normalizePlate(row.plate);
    if (plate) seen.set(plate, [...(seen.get(plate) ?? []), row]);
  }

  // Every car we hold, read once: a list has thousands of rows.
  const CAR = {
    id: true,
    plate: true,
    province: true,
    cooperativeId: true,
    chassisNumber: true,
    brand: true,
    model: true,
    fuel: true,
    portfolio: true,
    rentalStatus: true,
    contractPeriods: {
      where: { endsOn: null },
      select: { startsOn: true, driver: { select: { id: true, name: true, phone: true } } },
    },
  } as const;
  const held = new Map((await db.car.findMany({ select: CAR })).map((car) => [car.plate, car]));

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

  for (let row of file.rows) {
    const plate = normalizePlate(row.plate);
    const reject = (reason: string) => outcomes.push({ line: row.line, plate: plate || row.plate, result: "rejected", reason });

    if (!plate) {
      reject("no plate");
      continue;
    }
    if (row.misaligned) {
      reject("a value sits under a column with no heading: the row's cells have slipped sideways");
      continue;
    }
    const twins = seen.get(plate)!;
    if (twins.length > 1) {
      if (twins.some((twin) => twin.misaligned || said(twin) !== said(twins[0]!))) {
        reject(`the plate appears on more than one row, and the rows disagree (lines ${twins.map((twin) => twin.line).join(", ")})`);
        continue;
      }
      if (row !== twins[0]) {
        outcomes.push({ line: row.line, plate, result: "repeated", firstLine: twins[0]!.line });
        continue;
      }
    }
    // A name on a car that is not rented out is not its Renter.
    if (row.holderName && NOT_RENTED.includes(squash(row.rentalStatus))) {
      namesNotRented++;
      row = { ...row, holderName: "", holderPhone: "", holderSince: "" };
    }
    const long = DETAIL_COLUMNS.find((column) => squash(row[column]).length > MAX_DETAIL);
    if (long) {
      reject(`the ${DETAIL_NAMES[long]} is too long`);
      continue;
    }
    const details: CarDetails = {};
    for (const column of DETAIL_COLUMNS) {
      if (squash(row[column])) details[DETAIL_FIELDS[column]] = squash(row[column]);
    }
    const since = row.holderSince ? parseImportDate(row.holderSince) : null;
    if (row.holderSince && !since) {
      reject(`the contract start "${row.holderSince}" is not a date`);
      continue;
    }
    // A phone we cannot read is left out and said so: the Renter's name is
    // worth more than a rejected row, and the Clerk can add the phone.
    let phone = row.holderPhone ? normalizePhone(row.holderPhone) : "";
    // Excel drops a mobile number's leading 0 when the cell is a number.
    if (/^[1-9]\d{8}$/.test(phone)) phone = `0${phone}`;
    const phoneUnread = phone !== "" && !isValidPhone(phone);
    if (phoneUnread && row.holderName) {
      phone = "";
      phonesUnread++;
      row = { ...row, holderPhone: "" };
    } else if (phoneUnread) {
      reject("the phone is not a phone number");
      continue;
    }
    if (row.holderPhone && !row.holderName) {
      reject("a phone without the Renter's name");
      continue;
    }
    const person = { name: row.holderName, phone };
    const invalid =
      checkCarInput({ plate, province: row.province }) ??
      (row.cooperative ? checkCooperativeName(row.cooperative) : null) ??
      (row.holderName ? checkPerson(person) : null);
    if (invalid) {
      reject(carError(invalid));
      continue;
    }

    const car = held.get(plate);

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
      if (row.holderName) what.push(`Renter ${squash(row.holderName)}`);
      inList.push(plate);
      if (!dryRun) {
        const made = await createCar(db, workshopId, {
          plate,
          province: row.province,
          cooperativeId: coop.id!,
          details: { ...details, listReadOn: listDay },
        });
        if (!made.ok) {
          reject(carError(made.error));
          continue;
        }
        if (row.holderName) {
          const renter = await changeContractHolder(db, workshopId, made.id, person, since ?? today);
          if (!renter.ok) {
            outcomes.push({ line: row.line, plate, result: "created", what: [...what.slice(0, 1), `Renter not set: ${carError(renter.error)}`] });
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
    const data: { cooperativeId?: string; province?: string } & CarDetails = {};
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
    for (const column of DETAIL_COLUMNS) {
      const field = DETAIL_FIELDS[column];
      const value = details[field];
      if (value && value !== (car[field] ?? "")) {
        what.push(`${DETAIL_NAMES[column]} → ${value}`);
        data[field] = value;
      }
    }
    const phoneChanges = !holderChanges && current && phone && phone !== (current.driver.phone ?? "");
    if (holderChanges) what.push(`Renter → ${squash(row.holderName)}`);
    if (phoneChanges) what.push("Renter's phone");

    inList.push(plate);
    if (what.length === 0) {
      outcomes.push({ line: row.line, plate, result: "unchanged" });
      continue;
    }
    if (!dryRun) {
      // The holder first: if it is refused (someone changed it a moment
      // ago), the row is rejected with nothing else written.
      if (holderChanges) {
        const renter = await changeContractHolder(db, workshopId, car.id, person, startsOn);
        if (!renter.ok) {
          inList.pop();
          reject(carError(renter.error));
          continue;
        }
      }
      if (Object.keys(data).length > 0) await db.car.update({ where: { id: car.id }, data });
      if (phoneChanges) await db.driver.update({ where: { id: current!.driver.id }, data: { phone } });
    }
    outcomes.push({ line: row.line, plate, result: "changed", what });
  }

  // Every car the list named is stamped with the list's day.
  if (!dryRun) {
    for (let at = 0; at < inList.length; at += 500) {
      await db.car.updateMany({
        where: { plate: { in: inList.slice(at, at + 500) }, NOT: { listReadOn: listDay } },
        data: { listReadOn: listDay },
      });
    }
  }

  const counts = { created: 0, changed: 0, unchanged: 0, repeated: 0, rejected: 0 };
  for (const outcome of outcomes) counts[outcome.result]++;
  return {
    dryRun,
    rows: outcomes,
    cooperativesCreated,
    unknownColumns: file.unknownColumns ?? [],
    withoutPeople: file.withoutPeople ?? false,
    namesNotRented,
    phonesUnread,
    counts,
  };
}

/** The report as plain lines, for the command line. */
export function formatReport(report: ImportReport): string {
  const lines = [
    report.dryRun ? "DRY RUN: nothing was written." : "Imported.",
    `created ${report.counts.created} · changed ${report.counts.changed} · unchanged ${report.counts.unchanged} · repeated ${report.counts.repeated} · rejected ${report.counts.rejected}`,
  ];
  if (report.withoutPeople) lines.push("Without people: no name, phone or contract date was read from the file.");
  if (report.namesNotRented) lines.push(`Names left out because the car is not rented out: ${report.namesNotRented}`);
  if (report.phonesUnread) lines.push(`Phones left out because they are not phone numbers: ${report.phonesUnread}`);
  if (report.cooperativesCreated.length) lines.push(`Cooperatives added: ${report.cooperativesCreated.join(", ")}`);
  if (report.unknownColumns.length) lines.push(`Columns ignored: ${report.unknownColumns.join(", ")}`);
  for (const row of report.rows) {
    if (row.result === "unchanged" || row.result === "repeated") continue;
    const detail = row.result === "rejected" ? row.reason : row.what.join("; ");
    lines.push(`  line ${row.line}  ${row.plate}  ${row.result}: ${detail}`);
  }
  return lines.join("\n");
}
