import type { StaffDb } from "@/lib/access";
import { isUniqueViolation } from "@/lib/db-errors";
import { bahtToSatang } from "@/lib/money";

/**
 * The Workshop's Parts List (issue 16; decisions 25 and 28; CONTEXT.md:
 * Parts List). One list, shared by every Branch.
 *
 * Every function takes the caller's own forStaff() client. The price is
 * read like any other field: for a Mechanic or Storekeeper, lib/access.ts
 * removes it from the answer, so the same search serves everyone and no
 * screen has to remember to hide it. Only a Manager may write.
 *
 * Mistakes a person can make come back as an error KEY from messages
 * (errors.*).
 */

export type PartError = "required" | "nameTooLong" | "invalidPrice" | "partTaken" | "notFound";

export type PartResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: PartError };

const MAX_NAME = 120;
/** More parts than this for one search means the person should type more. */
export const PART_SEARCH_LIMIT = 50;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: PartError) => ({ ok: false, error }) as const;

/**
 * Parts whose name contains what was typed, ignoring case, in name order;
 * every part (up to the limit) when nothing was typed. A name that starts
 * with what was typed comes first.
 */
export async function findParts(db: StaffDb, typed: string) {
  const q = squash(typed);
  const select = { id: true, name: true, priceSatang: true, counted: true } as const;
  if (!q) return db.part.findMany({ orderBy: { name: "asc" }, take: PART_SEARCH_LIMIT, select });
  // Names that start with it first, BEFORE the limit, so an exact name is
  // never pushed off the list by many names that merely contain it.
  const starts = await db.part.findMany({
    where: { name: { startsWith: q, mode: "insensitive" } },
    orderBy: { name: "asc" },
    take: PART_SEARCH_LIMIT,
    select,
  });
  if (starts.length >= PART_SEARCH_LIMIT) return starts;
  const rest = await db.part.findMany({
    where: {
      name: { contains: q, mode: "insensitive" },
      NOT: { name: { startsWith: q, mode: "insensitive" } },
    },
    orderBy: { name: "asc" },
    take: PART_SEARCH_LIMIT - starts.length,
    select,
  });
  return [...starts, ...rest];
}

/** A part as the list shows it; `priceSatang` is absent for those who never see a price. */
export type PartRow = Awaited<ReturnType<typeof findParts>>[number];

function clean(input: { name: string; price: string }) {
  const name = squash(input.name);
  if (!name || !input.price.trim()) return "required" as const;
  if (name.length > MAX_NAME) return "nameTooLong" as const;
  const priceSatang = bahtToSatang(input.price);
  if (priceSatang == null) return "invalidPrice" as const;
  return { name, priceSatang };
}

/** A Manager adds a part. Names are unique in one Workshop. */
export async function createPart(
  db: StaffDb,
  workshopId: string,
  input: { name: string; price: string },
): Promise<PartResult<{ id: string }>> {
  const part = clean(input);
  if (typeof part === "string") return fail(part);
  try {
    const row = await db.part.create({ data: { workshopId, ...part }, select: { id: true } });
    return { ok: true, id: row.id };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("partTaken");
    throw error;
  }
}

/** A Manager changes a part's name or price. */
export async function updatePart(
  db: StaffDb,
  partId: string,
  input: { name: string; price: string },
): Promise<PartResult> {
  const part = clean(input);
  if (typeof part === "string") return fail(part);
  try {
    const { count } = await db.part.updateMany({ where: { id: partId }, data: part });
    return count === 1 ? { ok: true } : fail("notFound");
  } catch (error) {
    if (isUniqueViolation(error)) return fail("partTaken");
    throw error;
  }
}

/**
 * A Manager chooses whether a part's stock is counted (issue 61): counted
 * parts take stock coming in and show what remains. Turning it off keeps
 * every entry; the part only stops showing a remaining figure.
 */
export async function setPartCounted(db: StaffDb, partId: string, counted: boolean): Promise<PartResult> {
  const { count } = await db.part.updateMany({ where: { id: partId }, data: { counted } });
  return count === 1 ? { ok: true } : fail("notFound");
}
