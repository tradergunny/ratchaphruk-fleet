import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import type { Payer } from "@/lib/generated/prisma/enums";
import { can } from "@/lib/permissions";
import { forWorkshop } from "@/lib/tenant";

/**
 * The work on a Visit (issue 15; decisions 9 and 23; CONTEXT.md: Mechanic,
 * Repair Type).
 *
 * The Mechanic records their own work on an open Visit of their Branch: a
 * Repair Type picked from the Workshop's list, or freely typed text when
 * nothing fits, and an optional note. The Clerk and the Manager can record
 * work too. Nobody marks work as finished: a Visit does not track work.
 *
 * Everything goes through the person's own client (lib/access.ts), which
 * keeps a Mechanic to their own Branch's Visits and refuses the roles that
 * may not write work. Two rules sit on top of it, here:
 * - work changes only while its Visit is open;
 * - a Mechanic changes or removes only the work they added themselves, so
 *   the name on each piece stays true. The counter can change any.
 *
 * Mistakes a person can make come back as an error KEY from messages
 * (errors.*).
 */

export type WorkError =
  | "required"
  | "notFound"
  | "visitClosed"
  | "workTooLong"
  | "noteTooLong"
  | "notYours"
  | "hasRequisition";

export type WorkResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: WorkError };

/** Who is recording: their client's Actor, plus who they are. */
export type Recorder = Actor & { staffId: string; name: string };

export type WorkInput = {
  /** A Repair Type from the list; wins over `text` when both are given. */
  repairTypeId?: string;
  /** Freely typed work, when no Repair Type fits. */
  text?: string;
  note?: string;
};

const MAX_TITLE = 120;
const MAX_NOTE = 300;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: WorkError) => ({ ok: false, error }) as const;

function clientFor(recorder: Recorder) {
  if (!can(recorder.role, "work.record")) {
    throw new AccessError(`a ${recorder.role} cannot record work`);
  }
  return forStaff(recorder);
}

/** What the work is called and which Repair Type it is, or why not. */
async function resolveWork(db: StaffDb, input: WorkInput) {
  const note = squash(input.note ?? "") || null;
  if (note && note.length > MAX_NOTE) return fail("noteTooLong");
  if (input.repairTypeId) {
    const type = await db.repairType.findUnique({
      where: { id: input.repairTypeId },
      select: { id: true, name: true, active: true, payer: true },
    });
    if (!type || !type.active) return fail("notFound");
    return { ok: true as const, repairTypeId: type.id, title: type.name, note, payer: type.payer };
  }
  const title = squash(input.text ?? "");
  if (!title) return fail("required");
  if (title.length > MAX_TITLE) return fail("workTooLong");
  // Freely typed work is paid by the Contract Holder until the Clerk says otherwise (ADR-001).
  return { ok: true as const, repairTypeId: null, title, note, payer: "CONTRACT_HOLDER" as Payer };
}

/** The Visit, if this person can reach it and it is still open. */
async function openVisitFor(db: StaffDb, visitId: string) {
  const visit = await db.visit.findUnique({
    where: { id: visitId },
    select: { id: true, branchId: true, closedAt: true },
  });
  if (!visit) return fail("notFound");
  if (visit.closedAt) return fail("visitClosed");
  return { ok: true as const, visit };
}

/** A piece of work this person may change: on an open Visit, and their own if they are a Mechanic. */
async function changeableWork(db: StaffDb, recorder: Recorder, workItemId: string) {
  const item = await db.workItem.findUnique({
    where: { id: workItemId },
    select: { id: true, visitId: true, addedByStaffId: true, repairTypeId: true, title: true },
  });
  if (!item) return fail("notFound");
  if (recorder.role === "MECHANIC" && item.addedByStaffId !== recorder.staffId) return fail("notYours");
  const open = await openVisitFor(db, item.visitId);
  if (!open.ok) return open;
  return { ok: true as const, item };
}

/** Add a piece of work to an open Visit. */
export async function addWork(
  recorder: Recorder,
  visitId: string,
  input: WorkInput,
): Promise<WorkResult<{ id: string }>> {
  const db = clientFor(recorder);
  const open = await openVisitFor(db, visitId);
  if (!open.ok) return open;
  const work = await resolveWork(db, input);
  if (!work.ok) return work;
  const row = await db.workItem.create({
    data: {
      workshopId: recorder.workshopId,
      // The Visit's Branch: a Manager records work at any Branch.
      branchId: open.visit.branchId,
      visitId: open.visit.id,
      repairTypeId: work.repairTypeId,
      title: work.title,
      note: work.note,
      payer: work.payer,
      addedByStaffId: recorder.staffId,
      addedByName: recorder.name,
    },
    select: { id: true },
  });
  return { ok: true, id: row.id };
}

/** Change what a piece of work is, or its note. Who added it stays. */
export async function updateWork(recorder: Recorder, workItemId: string, input: WorkInput): Promise<WorkResult> {
  const db = clientFor(recorder);
  const found = await changeableWork(db, recorder, workItemId);
  if (!found.ok) return found;
  // The same Repair Type as before keeps the name it was recorded under,
  // even if the type was renamed or retired since: only the note changes.
  const same = input.repairTypeId != null && input.repairTypeId === found.item.repairTypeId;
  const work = same
    ? await resolveWork(db, { text: found.item.title, note: input.note })
    : await resolveWork(db, input);
  if (!work.ok) return work;
  const changedKind = !same && (work.repairTypeId !== found.item.repairTypeId || work.title !== found.item.title);
  await db.workItem.update({
    where: { id: found.item.id },
    data: {
      repairTypeId: same ? found.item.repairTypeId : work.repairTypeId,
      title: work.title,
      note: work.note,
      // Different work is paid for as that work is (ADR-001).
      ...(changedKind ? { payer: work.payer } : {}),
    },
  });
  if (changedKind) await forgetPriceOfChangedWork(recorder.workshopId, found.item.id);
  return { ok: true };
}

/**
 * Work that became different work drops the price set for what it was, so
 * its new Repair Type's suggested price fills in again (lib/closing.ts). A
 * Mechanic may change their work but never reads or writes a price (rule 3
 * of lib/access.ts), so this one write goes through forWorkshop(). It only
 * ever clears a price; it never sets one.
 */
async function forgetPriceOfChangedWork(workshopId: string, workItemId: string) {
  await forWorkshop(workshopId).workItem.update({
    where: { id: workItemId },
    data: {
      priceSatang: null,
      priceChangedByStaffId: null,
      priceChangedByName: null,
      priceChangedFromSatang: null,
      priceChangedAt: null,
    },
  });
}

/** Remove a piece of work, say one added by mistake. */
export async function removeWork(recorder: Recorder, workItemId: string): Promise<WorkResult> {
  const db = clientFor(recorder);
  const found = await changeableWork(db, recorder, workItemId);
  if (!found.ok) return found;
  // Parts were asked for it: the requisition names this piece of work.
  if ((await db.partsRequisition.count({ where: { workItemId: found.item.id } })) > 0) {
    return fail("hasRequisition");
  }
  await db.workItem.delete({ where: { id: found.item.id } });
  return { ok: true };
}

// ----------------------------------------------------------------- reads

/** The Visit's work, oldest first, with each Repair Type's group. */
export function listWork(db: StaffDb, visitId: string) {
  return db.workItem.findMany({
    where: { visitId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      note: true,
      repairTypeId: true,
      addedByStaffId: true,
      addedByName: true,
      createdAt: true,
      repairType: { select: { group: { select: { name: true } } } },
    },
  });
}

/** How many pieces of work each of these Visits has. */
export async function countWork(db: StaffDb, visitIds: string[]) {
  if (visitIds.length === 0) return new Map<string, number>();
  const rows = await db.workItem.groupBy({
    by: ["visitId"],
    where: { visitId: { in: visitIds } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.visitId, row._count._all]));
}

export type WorkRow = Awaited<ReturnType<typeof listWork>>[number];

/** The Repair Types still offered, in the list's order, for picking work. */
export async function listRepairTypes(db: StaffDb) {
  const groups = await db.repairGroup.findMany({
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: {
      name: true,
      types: { where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } },
    },
  });
  return groups.flatMap((group) => group.types.map((type) => ({ ...type, group: group.name })));
}

export type RepairTypeOption = Awaited<ReturnType<typeof listRepairTypes>>[number];
