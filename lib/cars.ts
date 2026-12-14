import type { StaffDb } from "@/lib/access";
import { isUniqueViolation } from "@/lib/db-errors";
import { endLinksOfPerson } from "@/lib/line-link";
import { isValidPhone, normalizePhone, normalizePlate } from "@/lib/normalize";

/**
 * Cars, their Cooperative, their Contract Holder and their regular Drivers
 * (issue 13; CONTEXT.md: Cooperative, Contract Holder, Driver).
 *
 * Every function takes the caller's own forStaff() client, so lib/access.ts
 * decides who may do what: a Mechanic calling createCar() is refused by the
 * data layer, whatever a screen shows. Cars are Workshop-wide, so a Clerk of
 * any Branch finds the same car.
 *
 * Plates go through normalizePlate() on every write and every lookup. A
 * plate is unique in one Workshop, ignoring province.
 *
 * Mistakes a person can make at a form come back as an error KEY from
 * messages (errors.*), not as a thrown error.
 */

export type CarError =
  | "required"
  | "nameTooLong"
  | "notFound"
  | "plateTooLong"
  | "plateTaken"
  | "provinceTooLong"
  | "invalidPhone"
  | "lineTooLong"
  | "invalidDate"
  | "startsBeforeCurrent"
  | "alreadyContractHolder"
  | "alreadyRegularDriver"
  | "cooperativeTaken";

export type CarResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: CarError };

const fail = (error: CarError) => ({ ok: false, error }) as const;

const MAX_NAME = 80;
const MAX_PLATE = 16;
const MAX_PROVINCE = 40;
const MAX_LINE = 50;
/** More cars than this for one search means the person should type more. */
export const SEARCH_LIMIT = 20;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");

// ------------------------------------------------------------------- search

const PERSON = { select: { id: true, name: true, phone: true, lineContact: true } } as const;

/** What the counter shows for each car. */
const CAR_SUMMARY = {
  id: true,
  plate: true,
  province: true,
  brand: true,
  model: true,
  fuel: true,
  cooperative: { select: { id: true, name: true } },
  contractPeriods: {
    where: { endsOn: null },
    select: { id: true, startsOn: true, driver: PERSON },
  },
  regularDrivers: {
    orderBy: { createdAt: "asc" },
    select: { id: true, driver: PERSON },
  },
  // Whose LINE is linked to this car now (issue 28).
  lineLinks: {
    where: { usedAt: { not: null }, unlinkedAt: null },
    select: { driverId: true },
  },
} as const;

type RawSummary = {
  contractPeriods: { id: string; startsOn: Date; driver: { id: string; name: string; phone: string | null; lineContact: string | null } }[];
};
const summarize = <T extends RawSummary & { lineLinks: { driverId: string }[] }>({
  contractPeriods,
  lineLinks,
  ...car
}: T) => ({
  ...car,
  contract: contractPeriods[0] ?? null,
  /** The people whose LINE is linked to this car now. */
  lineLinked: lineLinks.map((link) => link.driverId),
});

/** One car, as the counter shows it, or null. */
export async function getCar(db: StaffDb, carId: string) {
  const car = await db.car.findUnique({ where: { id: carId }, select: CAR_SUMMARY });
  return car ? summarize(car) : null;
}

/** What the plate search shows for each car. */
export type CarSummary = Awaited<ReturnType<typeof findCars>>[number];

/**
 * Cars whose plate contains what was typed, ignoring spacing, dashes and
 * the province. An exact match comes first. Empty input finds nothing.
 *
 * The answer names the car's people, so only a role that may read Drivers
 * (lib/access.ts) can call this; others are refused by the data layer.
 */
export async function findCars(db: StaffDb, typed: string) {
  const plate = normalizePlate(typed);
  if (!plate) return [];
  const cars = await db.car.findMany({
    where: { plate: { contains: plate } },
    orderBy: { plate: "asc" },
    take: SEARCH_LIMIT,
    select: CAR_SUMMARY,
  });
  return cars
    .map(summarize)
    .sort((a, b) => Number(b.plate === plate) - Number(a.plate === plate));
}

// --------------------------------------------------------------- every car

/** Cars on one page of the list of every car. */
export const CARS_PAGE_SIZE = 50;

export type CarListFilter = {
  /** Part of a plate, or part of the Renter's name. */
  search?: string;
  cooperativeId?: string;
  portfolio?: string;
  rentalStatus?: string;
  brand?: string;
};

const CAR_ROW = {
  id: true,
  plate: true,
  brand: true,
  model: true,
  fuel: true,
  portfolio: true,
  rentalStatus: true,
  cooperative: { select: { name: true } },
  contractPeriods: {
    where: { endsOn: null },
    select: { driver: { select: { name: true, phone: true } } },
  },
} as const;

function carListWhere(filter: CarListFilter) {
  const search = squash(filter.search ?? "");
  const plate = normalizePlate(search);
  return {
    ...(filter.cooperativeId ? { cooperativeId: filter.cooperativeId } : {}),
    ...(filter.portfolio ? { portfolio: filter.portfolio } : {}),
    ...(filter.rentalStatus ? { rentalStatus: filter.rentalStatus } : {}),
    ...(filter.brand ? { brand: filter.brand } : {}),
    ...(search
      ? {
          OR: [
            { plate: { contains: plate } },
            { contractPeriods: { some: { endsOn: null, driver: { name: { contains: search, mode: "insensitive" as const } } } } },
          ],
        }
      : {}),
  };
}

/**
 * Every car the Workshop holds, one page at a time, by plate (M9 decision
 * 49): the list a plate search cannot give. It names each car's Renter, so
 * only a role that may read Drivers can call it (lib/access.ts).
 */
export async function listCars(db: StaffDb, filter: CarListFilter, page: number) {
  const where = carListWhere(filter);
  const total = await db.car.count({ where });
  const pages = Math.max(1, Math.ceil(total / CARS_PAGE_SIZE));
  const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const cars = await db.car.findMany({
    where,
    orderBy: { plate: "asc" },
    skip: (at - 1) * CARS_PAGE_SIZE,
    take: CARS_PAGE_SIZE,
    select: CAR_ROW,
  });
  return {
    total,
    page: at,
    pages,
    cars: cars.map(({ contractPeriods, ...car }) => ({ ...car, renter: contractPeriods[0]?.driver ?? null })),
  };
}

/**
 * What the list of every car can be narrowed by, and how many cars each
 * Rental status has. One query after another: the local database mixes up
 * simultaneous ones.
 */
export async function carListFacets(db: StaffDb) {
  const values = async (field: "portfolio" | "rentalStatus" | "brand") => {
    const rows = await db.car.findMany({
      distinct: [field],
      select: { portfolio: true, rentalStatus: true, brand: true },
      orderBy: { [field]: "asc" },
    });
    return rows.map((row) => row[field]).filter((value): value is string => !!value);
  };
  const cooperatives = await db.cooperative.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const portfolios = await values("portfolio");
  const brands = await values("brand");
  const rentalStatuses: { status: string; count: number }[] = [];
  for (const status of await values("rentalStatus")) {
    rentalStatuses.push({ status, count: await db.car.count({ where: { rentalStatus: status } }) });
  }
  rentalStatuses.sort((a, b) => b.count - a.count);
  return { total: await db.car.count(), cooperatives, portfolios, brands, rentalStatuses };
}

// ------------------------------------------------------------------- create

/**
 * The checks createCar() makes on what was typed, before it reads or writes
 * anything, so the import's dry run can predict its answer
 * (lib/fleet-import.ts).
 */
export function checkCarInput(input: { plate: string; province?: string }): CarError | null {
  const plate = normalizePlate(input.plate);
  if (!plate) return "required";
  if (plate.length > MAX_PLATE) return "plateTooLong";
  const province = squash(input.province ?? "");
  if (province.length > MAX_PROVINCE) return "provinceTooLong";
  return null;
}

/** The checks createCooperative() makes on a name, likewise. */
export function checkCooperativeName(nameInput: string): CarError | null {
  const name = squash(nameInput);
  if (!name) return "required";
  if (name.length > MAX_NAME) return "nameTooLong";
  return null;
}

/**
 * What the owner's own list of cars says about a car (M9 decisions 42 to 47;
 * CONTEXT.md: Portfolio, Rental status). Only the import sets these
 * (lib/fleet-import.ts): nobody types them in at the counter.
 */
export type CarDetails = {
  chassisNumber?: string;
  brand?: string;
  model?: string;
  fuel?: string;
  portfolio?: string;
  rentalStatus?: string;
  listReadOn?: Date;
};

/**
 * A car typed in at the counter because the search did not find it. It
 * starts with no Contract Holder (issue 13).
 */
export async function createCar(
  db: StaffDb,
  workshopId: string,
  input: { plate: string; province?: string; cooperativeId: string; details?: CarDetails },
): Promise<CarResult<{ id: string; plate: string }>> {
  const invalid = checkCarInput(input);
  if (invalid) return fail(invalid);
  if (!input.cooperativeId) return fail("required");
  const plate = normalizePlate(input.plate);
  const province = squash(input.province ?? "") || null;

  const cooperative = await db.cooperative.findUnique({
    where: { id: input.cooperativeId },
    select: { id: true },
  });
  if (!cooperative) return fail("notFound");

  try {
    const car = await db.car.create({
      data: { workshopId, plate, province, cooperativeId: cooperative.id, ...input.details },
      select: { id: true, plate: true },
    });
    return { ok: true, ...car };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("plateTaken");
    throw error;
  }
}

// ------------------------------------------------------------------ people

/** An existing Driver, or a new person typed in at the counter. */
export type PersonInput =
  | { driverId: string }
  | { name: string; phone?: string; lineContact?: string };

type Tx = Parameters<Parameters<StaffDb["$transaction"]>[0]>[0];

function cleanPerson(input: { name: string; phone?: string; lineContact?: string }) {
  const name = squash(input.name);
  if (!name) return "required" as const;
  if (name.length > MAX_NAME) return "nameTooLong" as const;
  const phone = input.phone?.trim() ? normalizePhone(input.phone) : null;
  if (phone !== null && !isValidPhone(phone)) return "invalidPhone" as const;
  const lineContact = input.lineContact?.trim() || null;
  if (lineContact && lineContact.length > MAX_LINE) return "lineTooLong" as const;
  return { name, phone, lineContact };
}

/**
 * The Driver a form names. A new person is always a new Driver: a phone is
 * not an identity key, and two people may share a name.
 */
async function resolvePerson(
  tx: Tx,
  workshopId: string,
  input: PersonInput,
): Promise<CarResult<{ driverId: string }>> {
  if ("driverId" in input) {
    const driver = await tx.driver.findUnique({ where: { id: input.driverId }, select: { id: true } });
    return driver ? { ok: true, driverId: driver.id } : fail("notFound");
  }
  const person = cleanPerson(input);
  if (typeof person === "string") return fail(person);
  const driver = await tx.driver.create({ data: { workshopId, ...person }, select: { id: true } });
  return { ok: true, driverId: driver.id };
}

/** Validates a new person's fields before anything is written. */
export function checkPerson(input: PersonInput): CarError | null {
  if ("driverId" in input) return input.driverId ? null : "required";
  const person = cleanPerson(input);
  return typeof person === "string" ? person : null;
}

// --------------------------------------------------------- Contract Holder

/**
 * Make `person` the car's Contract Holder from `startsOn` (a calendar date).
 * The open period, if any, ends on that date and is kept; the new one starts
 * then. A regular Driver who becomes the Contract Holder stops being listed
 * as a regular Driver, since those drive the car WITHOUT holding its
 * contract. All of it happens in one transaction, and the database allows
 * only one open period per car, so two people changing it at once cannot
 * leave two Contract Holders.
 */
export async function changeContractHolder(
  db: StaffDb,
  workshopId: string,
  carId: string,
  person: PersonInput,
  startsOn: Date | null,
): Promise<CarResult<{ periodId: string }>> {
  if (!startsOn) return fail("invalidDate");
  const invalid = checkPerson(person);
  if (invalid) return fail(invalid);

  try {
    return await db.$transaction(async (tx) => {
      const car = await tx.car.findUnique({ where: { id: carId }, select: { id: true } });
      if (!car) return fail("notFound");

      const open = await tx.contractPeriod.findFirst({
        where: { carId, endsOn: null },
        select: { id: true, driverId: true, startsOn: true },
      });
      if (open && startsOn < open.startsOn) return fail("startsBeforeCurrent");

      const resolved = await resolvePerson(tx, workshopId, person);
      if (!resolved.ok) return resolved;
      if (open?.driverId === resolved.driverId) return fail("alreadyContractHolder");

      if (open) {
        // Only the period that is still open: if someone else ended it a
        // moment ago, nothing is updated and the create below is refused by
        // the one-open-period index instead of overwriting their change.
        const { count } = await tx.contractPeriod.updateMany({
          where: { id: open.id, endsOn: null },
          data: { endsOn: startsOn },
        });
        if (count !== 1) throw new Error("the Contract Holder changed meanwhile");
        // The LINE contact belongs to the person: the old Contract Holder's
        // LINE no longer acts for this car (issue 28).
        await endLinksOfPerson(tx, carId, open.driverId);
      }
      const period = await tx.contractPeriod.create({
        data: { workshopId, carId, driverId: resolved.driverId, startsOn },
        select: { id: true },
      });
      await tx.regularDriver.deleteMany({ where: { carId, driverId: resolved.driverId } });
      return { ok: true as const, periodId: period.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("alreadyContractHolder");
    throw error;
  }
}

// ---------------------------------------------------------- regular Drivers

/** Name someone who regularly drives the car without holding its contract. */
export async function addRegularDriver(
  db: StaffDb,
  workshopId: string,
  carId: string,
  person: PersonInput,
): Promise<CarResult<{ id: string }>> {
  const invalid = checkPerson(person);
  if (invalid) return fail(invalid);
  try {
    return await db.$transaction(async (tx) => {
      const car = await tx.car.findUnique({ where: { id: carId }, select: { id: true } });
      if (!car) return fail("notFound");
      const resolved = await resolvePerson(tx, workshopId, person);
      if (!resolved.ok) return resolved;
      const holder = await tx.contractPeriod.count({
        where: { carId, driverId: resolved.driverId, endsOn: null },
      });
      if (holder > 0) return fail("alreadyContractHolder");
      const row = await tx.regularDriver.create({
        data: { workshopId, carId, driverId: resolved.driverId },
        select: { id: true },
      });
      return { ok: true as const, id: row.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("alreadyRegularDriver");
    throw error;
  }
}

/**
 * The person no longer regularly drives the car. The Driver stays; their
 * LINE no longer acts for this car (issue 28).
 */
export async function removeRegularDriver(db: StaffDb, regularDriverId: string): Promise<CarResult> {
  return db.$transaction(async (tx) => {
    const row = await tx.regularDriver.findUnique({
      where: { id: regularDriverId },
      select: { carId: true, driverId: true },
    });
    if (!row) return fail("notFound");
    const { count } = await tx.regularDriver.deleteMany({ where: { id: regularDriverId } });
    if (count !== 1) return fail("notFound");
    await endLinksOfPerson(tx, row.carId, row.driverId);
    return { ok: true } as const;
  });
}

// ------------------------------------------------------------- choosing

/** The Cooperatives a car can belong to, for the counter's forms. */
export function listCooperatives(db: StaffDb) {
  return db.cooperative.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** Everyone already known, for picking a person instead of retyping them. */
export function listDrivers(db: StaffDb) {
  return db.driver.findMany({
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, phone: true },
  });
}

// ------------------------------------------------------------ Cooperatives

/** A Manager adds a Cooperative. Names are unique in one Workshop. */
export async function createCooperative(
  db: StaffDb,
  workshopId: string,
  nameInput: string,
): Promise<CarResult<{ id: string }>> {
  const invalid = checkCooperativeName(nameInput);
  if (invalid) return fail(invalid);
  const name = squash(nameInput);
  try {
    const row = await db.cooperative.create({ data: { workshopId, name }, select: { id: true } });
    return { ok: true, id: row.id };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("cooperativeTaken");
    throw error;
  }
}
