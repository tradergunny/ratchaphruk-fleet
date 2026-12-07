import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import { isCheckViolation, isUniqueViolation } from "@/lib/db-errors";
import { parseDateInput, todayInput } from "@/lib/dates";
import type { StockEntryKind } from "@/lib/generated/prisma/enums";
import { can } from "@/lib/permissions";

/**
 * Tyres left in stock (issue 61, ruled by the founder on 2026-12-08): the
 * small part of "counting parts on the shelf" the owner's paper report needs,
 * for the parts the Manager chooses to count (Part.counted).
 *
 * Each Branch has its own parts room (decision 30), so stock is per Branch.
 * Its Storekeeper or the Manager records stock coming in (StockEntry): the
 * first entry may be an opening count; a correction is a new entry with its
 * reason. Nothing is changed or deleted (the migration's trigger).
 *
 * What remains is never typed in. At a Branch, it is every entry for the
 * part minus every piece of it handed out and signed for there SINCE ITS
 * FIRST ENTRY was recorded: handouts from before counting started are
 * already off the shelf the opening count counted.
 *
 * Every function takes the caller's own forStaff() client, so a Clerk or a
 * Storekeeper sees their own Branch only and a Manager sees them all.
 */

export type StockError =
  | "required"
  | "invalidQuantity"
  | "reasonRequired"
  | "noteTooLong"
  | "invalidDay"
  | "futureDay"
  | "notCounted"
  | "openingNotFirst"
  | "branchRequired"
  | "notFound";

export type StockResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: StockError };

const fail = (error: StockError) => ({ ok: false, error }) as const;
const squash = (input: string) => input.trim().replace(/\s+/g, " ");

const MAX_NOTE = 200;
/** More pieces than this in one entry is a typing mistake. */
const MAX_QUANTITY = 100_000;
export const STOCK_KINDS = ["OPENING", "RECEIVED", "CORRECTION"] as const satisfies readonly StockEntryKind[];

/** The person recording: a Manager names the Branch, a Storekeeper records at their own. */
export type Recorder = Actor & { staffId: string; name: string };

export type StockInput = {
  /** Ignored for a Storekeeper, who records at their own Branch. */
  branchId?: string;
  partId: string;
  kind: string;
  /** Whole pieces; a correction may be below zero. */
  quantity: string;
  /** "YYYY-MM-DD", Bangkok. */
  day: string;
  note?: string;
};

function assertRecorder(actor: Actor) {
  if (!can(actor.role, "stock.record")) throw new AccessError(`a ${actor.role} cannot record stock`);
}

/** Stock came in, was counted, or is corrected, at one Branch. */
export async function recordStock(
  recorder: Recorder,
  input: StockInput,
  now = new Date(),
): Promise<StockResult<{ id: string }>> {
  assertRecorder(recorder);
  const db = forStaff(recorder);

  const branchId = recorder.branchId ?? input.branchId ?? "";
  if (!branchId) return fail("branchRequired");
  if (!input.partId || !input.kind || !input.quantity.trim() || !input.day) return fail("required");
  const kind = STOCK_KINDS.find((k) => k === input.kind);
  if (!kind) return fail("required");

  const raw = input.quantity.trim();
  if (!/^-?\d+$/.test(raw)) return fail("invalidQuantity");
  const quantity = Number(raw);
  if (quantity === 0 || Math.abs(quantity) > MAX_QUANTITY) return fail("invalidQuantity");
  if (quantity < 0 && kind !== "CORRECTION") return fail("invalidQuantity");

  const note = squash(input.note ?? "") || null;
  if (note && note.length > MAX_NOTE) return fail("noteTooLong");
  if (kind === "CORRECTION" && !note) return fail("reasonRequired");

  const day = parseDateInput(input.day);
  if (!day) return fail("invalidDay");
  if (input.day > todayInput(now)) return fail("futureDay");

  // One after another: the local dev database mixes up simultaneous queries.
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { id: true } });
  if (!branch) return fail("notFound");
  const part = await db.part.findUnique({ where: { id: input.partId }, select: { counted: true } });
  if (!part) return fail("notFound");
  if (!part.counted) return fail("notCounted");
  if (kind === "OPENING" && (await db.stockEntry.count({ where: { branchId, partId: input.partId } })) > 0) {
    return fail("openingNotFirst");
  }

  try {
    const row = await db.stockEntry.create({
      data: {
        workshopId: recorder.workshopId,
        branchId,
        partId: input.partId,
        kind,
        quantity,
        day,
        note,
        recordedByStaffId: recorder.staffId,
        recordedByName: recorder.name,
        // The same clock as a signature's time, which counting starts against.
        createdAt: now,
      },
      select: { id: true },
    });
    return { ok: true, id: row.id };
  } catch (error) {
    // An opening count recorded a moment ago by someone else.
    if (isUniqueViolation(error)) return fail("openingNotFirst");
    // The database holds the same rules; someone changed things a moment ago.
    if (isCheckViolation(error)) {
      const now = await db.part.findUnique({ where: { id: input.partId }, select: { counted: true } });
      return fail(now?.counted ? "openingNotFirst" : "notCounted");
    }
    throw error;
  }
}

/** What remains of one counted part at one Branch. */
export type BranchStock = { branchId: string; left: number; started: boolean };

/**
 * What remains of each counted part, per Branch the caller can see, as it
 * stood at `at` (now by default): entries recorded before then, minus
 * handouts signed from the Branch's first entry until then. A Branch where
 * counting has not started has `started: false` and 0 left. Parts not
 * counted are not in the answer: they have no remaining figure.
 */
export async function stockLeft(
  db: StaffDb,
  options: { at?: Date; partIds?: string[] } = {},
): Promise<Map<string, BranchStock[]>> {
  const at = options.at ?? new Date();
  const counted = await db.part.findMany({
    where: { counted: true, ...(options.partIds ? { id: { in: options.partIds } } : {}) },
    select: { id: true },
  });
  const branches = await db.branch.findMany({ orderBy: { name: "asc" }, select: { id: true } });
  const result = new Map<string, BranchStock[]>();
  if (!counted.length) return result;
  const partIds = counted.map((p) => p.id);

  const entries = await db.stockEntry.findMany({
    where: { partId: { in: partIds }, createdAt: { lt: at } },
    select: { branchId: true, partId: true, quantity: true, createdAt: true },
  });
  const key = (branchId: string, partId: string) => `${branchId}:${partId}`;
  const ledger = new Map<string, { sum: number; start: Date }>();
  for (const entry of entries) {
    const k = key(entry.branchId, entry.partId);
    const row = ledger.get(k) ?? { sum: 0, start: entry.createdAt };
    row.sum += entry.quantity;
    if (entry.createdAt < row.start) row.start = entry.createdAt;
    ledger.set(k, row);
  }

  if (ledger.size) {
    const earliest = new Date(Math.min(...[...ledger.values()].map((row) => row.start.getTime())));
    // Read the signed requisitions first, then their rows: a person who is
    // not a Manager cannot filter through a relation into a Branch-scoped
    // table (lib/access.ts).
    const signed = await db.partsRequisition.findMany({
      where: { status: "SIGNED", signedAt: { gte: earliest, lt: at } },
      select: { id: true, signedAt: true },
    });
    const signedAt = new Map(signed.map((r) => [r.id, r.signedAt!]));
    const lines = signed.length
      ? await db.requisitionLine.findMany({
          where: { requisitionId: { in: [...signedAt.keys()] }, givenPartId: { in: partIds }, givenQuantity: { gt: 0 } },
          select: { requisitionId: true, branchId: true, givenPartId: true, givenQuantity: true },
        })
      : [];
    for (const line of lines) {
      const row = ledger.get(key(line.branchId, line.givenPartId!));
      // Handed out before counting started there, or where it never started.
      if (!row || signedAt.get(line.requisitionId)! < row.start) continue;
      row.sum -= line.givenQuantity!;
    }
  }

  for (const partId of partIds) {
    result.set(
      partId,
      branches.map((branch) => {
        const row = ledger.get(key(branch.id, partId));
        return { branchId: branch.id, left: row?.sum ?? 0, started: Boolean(row) };
      }),
    );
  }
  return result;
}

/** What remains of a part over the Branches given (all of them when null). */
export function leftAt(stock: BranchStock[], branchId: string | null): number {
  return stock.filter((s) => branchId == null || s.branchId === branchId).reduce((sum, s) => sum + s.left, 0);
}

/** The latest entries at the Branches the caller can see, newest first. */
export async function recentStockEntries(db: StaffDb, options: { branchId?: string; take?: number } = {}) {
  const entries = await db.stockEntry.findMany({
    where: options.branchId ? { branchId: options.branchId } : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.take ?? 30,
    select: {
      id: true,
      branchId: true,
      partId: true,
      kind: true,
      quantity: true,
      day: true,
      note: true,
      recordedByName: true,
      createdAt: true,
    },
  });
  const ids = [...new Set(entries.map((e) => e.partId))];
  const parts = ids.length ? await db.part.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(parts.map((p) => [p.id, p.name]));
  return entries.map((entry) => ({ ...entry, partName: names.get(entry.partId) ?? "" }));
}

/** The counted parts, by name: what the stock screen lists. */
export function countedParts(db: StaffDb) {
  return db.part.findMany({ where: { counted: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}
