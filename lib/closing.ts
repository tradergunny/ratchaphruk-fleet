import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import type { Payer, RequisitionStatus } from "@/lib/generated/prisma/enums";
import { bahtToSatang } from "@/lib/money";
import { can, type Permission } from "@/lib/permissions";

/**
 * The Clerk closes a Visit (issue 23; decisions 3, 6, 10, 16–19 and 28;
 * ADR-001; CONTEXT.md: Visit, Repair Bill, Payer).
 *
 * - Each piece of work gets a price. Its Repair Type's suggested price fills
 *   in, and the Clerk can change it with no approval. Changing a price that
 *   was already there records who, from what amount, and when.
 * - Each piece of work has a Payer, from its Repair Type (lib/work.ts); the
 *   Clerk can change it.
 * - Under each piece of work are the parts signed for on its Parts
 *   Requisitions, at their Parts List price. Each takes the Payer of its
 *   work, and the Clerk can change it.
 * - The total is only what the Contract Holder owes.
 * - A Visit with no work cannot be closed, unless the car left without a
 *   repair: then it closes with a reason and no bill.
 * - Closing fixes each price. A closed Visit no longer changes; a Manager can
 *   reopen it, with a reason that is kept.
 * - The name a Visit charged was copied when it opened and never changes once
 *   it is closed (the database refuses it too).
 *
 * Everything goes through the person's own client (lib/access.ts). Mistakes
 * come back as an error KEY from messages (errors.*).
 */

export type ClosingError =
  | "notFound"
  | "visitClosed"
  | "notClosed"
  | "invalidPrice"
  | "noWork"
  | "hasWork"
  | "workUnpriced"
  | "pendingRequisitions"
  | "reasonRequired"
  | "reasonTooLong";

export type ClosingResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: ClosingError; pending?: number };

/** Who is acting: their client's Actor, plus who they are. */
export type Closer = Actor & { staffId: string; name: string };

const MAX_REASON = 200;
const PENDING: RequisitionStatus[] = ["WAITING", "HANDED_OVER"];

const fail = (error: ClosingError) => ({ ok: false, error }) as const;
const squash = (input: string) => input.trim().replace(/\s+/g, " ");

/** A client or a transaction on it: the bill reads the same through either. */
type Db = Parameters<Parameters<StaffDb["$transaction"]>[0]>[0];

/**
 * Lock the Visit's row until the transaction ends, if it is still open.
 * Every change to the bill and closing itself take this lock first, so a
 * price or Payer changed while the Clerk closes lands wholly before the
 * closing (and in its total) or is refused after it.
 */
async function lockOpenVisit(tx: Db, visitId: string) {
  const { count } = await tx.visit.updateMany({
    where: { id: visitId, closedAt: null },
    data: { updatedAt: new Date() },
  });
  return count === 1;
}

/** Run a change to an open Visit's bill under its lock; false when it closed meanwhile. */
async function whileOpen(db: StaffDb, visitId: string, change: (tx: Db) => Promise<unknown>) {
  return db.$transaction(async (tx) => {
    if (!(await lockOpenVisit(tx, visitId))) return false;
    await change(tx);
    return true;
  });
}

function clientFor(actor: Actor, permission: Permission) {
  if (!can(actor.role, permission)) throw new AccessError(`a ${actor.role} cannot ${permission}`);
  return forStaff(actor);
}

// ------------------------------------------------------------------ the bill

/** One part signed for, as it is charged. */
export type BillPart = {
  lineId: string;
  name: string;
  quantity: number;
  /** Null for a typed part not on the Parts List: it charges nothing. */
  unitSatang: number | null;
  totalSatang: number | null;
  payer: Payer;
  /** The Clerk set this part's Payer apart from its work's. */
  ownPayer: boolean;
};

/** One piece of work, as it is charged. */
export type BillWork = {
  id: string;
  title: string;
  payer: Payer;
  /** The price set, or else the Repair Type's suggestion; null with neither. */
  priceSatang: number | null;
  /** The price shown is the suggestion, not yet set by anyone. */
  suggested: boolean;
  /** The last change to a price that was already there. */
  changed: { byName: string; fromSatang: number | null; at: Date } | null;
  parts: BillPart[];
};

/**
 * The Visit's bill as it stands: every piece of work with its price and
 * Payer, the parts signed for under it, and what the Contract Holder owes.
 * Once closed, prices are the ones fixed at closing.
 */
export async function visitBill(db: Db, visitId: string) {
  return (await visitBills(db, [visitId])).get(visitId) ?? null;
}

/**
 * The bills of several Visits at once, by Visit id, in a fixed number of
 * queries however many Visits there are (a car's history, issue 25). A
 * Visit not found is missing from the answer.
 */
export async function visitBills(db: Db, visitIds: string[]) {
  const ids = [...new Set(visitIds)];
  if (ids.length === 0) return new Map<string, ReturnType<typeof billOf>>();
  const visits = await db.visit.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      closedAt: true,
      closedByName: true,
      noRepairReason: true,
      totalSatang: true,
      chargedName: true,
    },
  });
  if (visits.length === 0) return new Map<string, ReturnType<typeof billOf>>();
  const found = visits.map((visit) => visit.id);

  // One after another: the local dev database mixes up simultaneous queries.
  const work = await db.workItem.findMany({
    where: { visitId: { in: found } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      visitId: true,
      title: true,
      payer: true,
      priceSatang: true,
      priceChangedByName: true,
      priceChangedFromSatang: true,
      priceChangedAt: true,
      repairType: { select: { suggestedPriceSatang: true } },
    },
  });
  const requisitions = await db.partsRequisition.findMany({
    where: { visitId: { in: found } },
    orderBy: { createdAt: "asc" },
    select: { id: true, visitId: true, status: true, workItemId: true },
  });
  const signed = requisitions.filter((requisition) => requisition.status === "SIGNED");
  // Only what was handed over and signed for is used (decision 26).
  const lines = signed.length
    ? await db.requisitionLine.findMany({
        where: { requisitionId: { in: signed.map((requisition) => requisition.id) }, givenQuantity: { gt: 0 } },
        orderBy: [{ createdAt: "asc" }, { position: "asc" }],
        select: { id: true, requisitionId: true, givenPartId: true, givenName: true, givenQuantity: true },
      })
    : [];
  const charges = await db.partCharge.findMany({
    where: { visitId: { in: found } },
    select: { requisitionLineId: true, payer: true, unitPriceSatang: true },
  });
  // Live Parts List prices are only needed for the parts of open Visits.
  const openIds = new Set(visits.filter((visit) => visit.closedAt == null).map((visit) => visit.id));
  const visitOfRequisition = new Map(signed.map((requisition) => [requisition.id, requisition.visitId]));
  const partIds = [
    ...new Set(
      lines.flatMap((line) =>
        line.givenPartId && openIds.has(visitOfRequisition.get(line.requisitionId) ?? "") ? [line.givenPartId] : [],
      ),
    ),
  ];
  const prices = partIds.length
    ? await db.part.findMany({ where: { id: { in: partIds } }, select: { id: true, priceSatang: true } })
    : [];

  const priceOf = new Map(prices.map((part) => [part.id, part.priceSatang as number]));
  const chargeOf = new Map(charges.map((charge) => [charge.requisitionLineId, charge]));
  return new Map(
    visits.map((visit) => {
      const own = new Set(signed.filter((requisition) => requisition.visitId === visit.id).map((requisition) => requisition.id));
      return [
        visit.id,
        billOf({
          visit,
          work: work.filter((item) => item.visitId === visit.id),
          requisitions: requisitions.filter((requisition) => requisition.visitId === visit.id),
          lines: lines.filter((line) => own.has(line.requisitionId)),
          chargeOf,
          priceOf,
        }),
      ] as const;
    }),
  );
}

type BillRows = {
  visit: { id: string; closedAt: Date | null; closedByName: string | null; noRepairReason: string | null; totalSatang: unknown; chargedName: string };
  work: {
    id: string;
    title: string;
    payer: Payer;
    priceSatang?: unknown;
    priceChangedByName: string | null;
    priceChangedFromSatang?: unknown;
    priceChangedAt: Date | null;
    repairType: { suggestedPriceSatang?: unknown } | null;
  }[];
  requisitions: { id: string; status: RequisitionStatus; workItemId: string | null }[];
  lines: { id: string; requisitionId: string; givenPartId: string | null; givenName: string | null; givenQuantity: number | null }[];
  chargeOf: Map<string, { payer: Payer | null; unitPriceSatang?: unknown }>;
  priceOf: Map<string, number>;
};

/** One Visit's bill, from its rows. */
function billOf({ visit, work, requisitions, lines, chargeOf, priceOf }: BillRows) {
  const closed = visit.closedAt != null;
  const signed = requisitions.filter((requisition) => requisition.status === "SIGNED");
  // A closed bill holds the parts it was closed with. A requisition signed
  // after a "close anyway" joins the bill only if the Visit is reopened.
  const billed = closed ? lines.filter((line) => chargeOf.has(line.id)) : lines;
  const workOf = new Map(signed.map((requisition) => [requisition.id, requisition.workItemId]));

  const items: BillWork[] = work.map((item) => {
    const suggestion = item.repairType?.suggestedPriceSatang as number | null | undefined;
    const set = (item.priceSatang ?? null) as number | null;
    const priceSatang = set ?? (closed ? null : (suggestion ?? null));
    const parts = billed
      .filter((line) => workOf.get(line.requisitionId) === item.id)
      .map((line): BillPart => {
        const charge = chargeOf.get(line.id);
        const unit = closed
          ? ((charge?.unitPriceSatang as number | null | undefined) ?? null)
          : line.givenPartId
            ? (priceOf.get(line.givenPartId) ?? null)
            : null;
        const quantity = line.givenQuantity ?? 0;
        return {
          lineId: line.id,
          name: line.givenName ?? "",
          quantity,
          unitSatang: unit,
          totalSatang: unit == null ? null : unit * quantity,
          payer: charge?.payer ?? item.payer,
          ownPayer: charge?.payer != null,
        };
      });
    return {
      id: item.id,
      title: item.title,
      payer: item.payer,
      priceSatang,
      suggested: set == null && priceSatang != null,
      changed:
        item.priceChangedByName && item.priceChangedAt
          ? {
              byName: item.priceChangedByName,
              fromSatang: (item.priceChangedFromSatang ?? null) as number | null,
              at: item.priceChangedAt,
            }
          : null,
      parts,
    };
  });

  let owedSatang = 0;
  let cooperativeSatang = 0;
  const add = (payer: Payer, amount: number | null) => {
    if (amount == null) return;
    if (payer === "CONTRACT_HOLDER") owedSatang += amount;
    else cooperativeSatang += amount;
  };
  for (const item of items) {
    add(item.payer, item.priceSatang);
    for (const part of item.parts) add(part.payer, part.totalSatang);
  }

  return {
    visit,
    closed,
    items,
    /** What the Contract Holder owes: the only total on the bill (decision 19). */
    owedSatang: closed && visit.totalSatang != null ? (visit.totalSatang as number) : owedSatang,
    cooperativeSatang,
    /** Pieces of work with no price yet, set or suggested. */
    unpricedWork: items.filter((item) => item.priceSatang == null).length,
    /** Parts not on the Parts List, which charge nothing. */
    unpricedParts: items.reduce((sum, item) => sum + item.parts.filter((part) => part.unitSatang == null).length, 0),
    /** Requisitions still waiting for handover or a signature: their parts are not on the bill. */
    pending: requisitions.filter((requisition) => PENDING.includes(requisition.status)).length,
  };
}

export type VisitBill = NonNullable<Awaited<ReturnType<typeof visitBill>>>;

// ------------------------------------------------------- prices and Payers

/** The piece of work, if this person can reach it on an open Visit. */
async function openWork(db: StaffDb, workItemId: string) {
  const item = await db.workItem.findUnique({
    where: { id: workItemId },
    select: {
      id: true,
      visitId: true,
      payer: true,
      priceSatang: true,
      repairType: { select: { suggestedPriceSatang: true } },
    },
  });
  if (!item) return fail("notFound");
  const visit = await db.visit.findUnique({ where: { id: item.visitId }, select: { closedAt: true } });
  if (!visit) return fail("notFound");
  if (visit.closedAt) return fail("visitClosed");
  return { ok: true as const, item };
}

/**
 * Set the price of a piece of work, typed in baht. No approval is needed
 * (decision 10). Replacing a price that was there, set or suggested,
 * records who changed it, from what amount, and when.
 */
export async function setWorkPrice(closer: Closer, workItemId: string, typed: string): Promise<ClosingResult> {
  const db = clientFor(closer, "visit.close");
  const satang = bahtToSatang(typed);
  if (satang == null) return fail("invalidPrice");
  const found = await openWork(db, workItemId);
  if (!found.ok) return found;
  const set = found.item.priceSatang as number | null;
  const before = set ?? (found.item.repairType?.suggestedPriceSatang as number | null | undefined) ?? null;
  if (set != null && satang === set) return { ok: true };
  const changed = await whileOpen(db, found.item.visitId, (tx) => tx.workItem.update({
    where: { id: workItemId },
    data: {
      priceSatang: satang,
      // Taking the suggestion, or pricing work that had no price, is not a change.
      ...(before != null && before !== satang
        ? {
            priceChangedByStaffId: closer.staffId,
            priceChangedByName: closer.name,
            priceChangedFromSatang: before,
            priceChangedAt: new Date(),
          }
        : {}),
    },
  }));
  return changed ? { ok: true } : fail("visitClosed");
}

/** Who pays for a piece of work. Its parts that follow it follow the change. */
export async function setWorkPayer(closer: Closer, workItemId: string, payer: Payer): Promise<ClosingResult> {
  const db = clientFor(closer, "visit.close");
  const found = await openWork(db, workItemId);
  if (!found.ok) return found;
  const changed = await whileOpen(db, found.item.visitId, (tx) =>
    tx.workItem.update({ where: { id: workItemId }, data: { payer } }),
  );
  return changed ? { ok: true } : fail("visitClosed");
}

/**
 * Who pays for one part signed for on this Visit. The same Payer as its
 * piece of work makes it follow the work again.
 */
export async function setPartPayer(closer: Closer, lineId: string, payer: Payer): Promise<ClosingResult> {
  const db = clientFor(closer, "visit.close");
  const line = await db.requisitionLine.findUnique({
    where: { id: lineId },
    select: { id: true, requisitionId: true, givenQuantity: true },
  });
  if (!line || !line.givenQuantity) return fail("notFound");
  const requisition = await db.partsRequisition.findUnique({
    where: { id: line.requisitionId },
    select: { status: true, visitId: true, workItemId: true },
  });
  if (!requisition || requisition.status !== "SIGNED" || !requisition.visitId || !requisition.workItemId) {
    return fail("notFound");
  }
  const found = await openWork(db, requisition.workItemId);
  if (!found.ok) return found;
  const own = payer === found.item.payer ? null : payer;
  const visit = await db.visit.findUniqueOrThrow({ where: { id: requisition.visitId }, select: { branchId: true } });
  const { visitId, workItemId } = requisition;
  const changed = await whileOpen(db, visitId, (tx) =>
    tx.partCharge.upsert({
      where: { workshopId_requisitionLineId: { workshopId: closer.workshopId, requisitionLineId: lineId } },
      update: { payer: own },
      create: {
        workshopId: closer.workshopId,
        branchId: visit.branchId,
        visitId,
        workItemId,
        requisitionLineId: lineId,
        payer: own,
      },
    }),
  );
  return changed ? { ok: true } : fail("visitClosed");
}

// ----------------------------------------------------------------- closing

/**
 * Close the Visit and fix its bill: each suggested price becomes the price,
 * each part's Parts List price is copied, and the Contract Holder's total
 * is kept. A requisition still waiting for handover or a signature is
 * refused with how many, until the Clerk closes anyway.
 */
export async function closeVisit(
  closer: Closer,
  visitId: string,
  options: { despitePending?: boolean } = {},
): Promise<ClosingResult> {
  const db = clientFor(closer, "visit.close");
  const visit = await db.visit.findUnique({ where: { id: visitId }, select: { branchId: true, closedAt: true } });
  if (!visit) return fail("notFound");
  if (visit.closedAt) return fail("visitClosed");

  // The bill is read and frozen under the Visit's lock, so a price or Payer
  // changed meanwhile is either in it or refused (lockOpenVisit above).
  return db.$transaction(async (tx): Promise<ClosingResult> => {
    if (!(await lockOpenVisit(tx, visitId))) return fail("visitClosed");
    const bill = (await visitBill(tx, visitId))!;
    if (bill.items.length === 0) return fail("noWork");
    if (bill.unpricedWork > 0) return fail("workUnpriced");
    if (bill.pending > 0 && !options.despitePending) {
      return { ok: false, error: "pendingRequisitions", pending: bill.pending };
    }
    for (const item of bill.items) {
      if (item.suggested) await tx.workItem.update({ where: { id: item.id }, data: { priceSatang: item.priceSatang } });
      for (const part of item.parts) {
        await tx.partCharge.upsert({
          where: { workshopId_requisitionLineId: { workshopId: closer.workshopId, requisitionLineId: part.lineId } },
          update: { unitPriceSatang: part.unitSatang },
          create: {
            workshopId: closer.workshopId,
            branchId: visit.branchId,
            visitId,
            workItemId: item.id,
            requisitionLineId: part.lineId,
            unitPriceSatang: part.unitSatang,
          },
        });
      }
    }
    await tx.visit.update({
      where: { id: visitId },
      data: {
        closedAt: new Date(),
        closedByStaffId: closer.staffId,
        closedByName: closer.name,
        totalSatang: bill.owedSatang,
      },
    });
    return { ok: true };
  });
}


/** The car left without a repair: close the Visit with the reason and no bill. */
export async function closeWithoutRepair(closer: Closer, visitId: string, typed: string): Promise<ClosingResult> {
  const db = clientFor(closer, "visit.close");
  const reason = squash(typed);
  if (!reason) return fail("reasonRequired");
  if (reason.length > MAX_REASON) return fail("reasonTooLong");
  const visit = await db.visit.findUnique({ where: { id: visitId }, select: { closedAt: true } });
  if (!visit) return fail("notFound");
  if (visit.closedAt) return fail("visitClosed");
  if ((await db.workItem.count({ where: { visitId } })) > 0) return fail("hasWork");
  const { count } = await db.visit.updateMany({
    where: { id: visitId, closedAt: null },
    data: { closedAt: new Date(), closedByStaffId: closer.staffId, closedByName: closer.name, noRepairReason: reason },
  });
  return count === 1 ? { ok: true } : fail("visitClosed");
}

/**
 * A Manager reopens a closed Visit, with a reason. The reopening keeps when
 * it had been closed, by whom, and for what total.
 */
export async function reopenVisit(manager: Closer, visitId: string, typed: string): Promise<ClosingResult> {
  const db = clientFor(manager, "visit.reopen");
  const reason = squash(typed);
  if (!reason) return fail("reasonRequired");
  if (reason.length > MAX_REASON) return fail("reasonTooLong");
  const visit = await db.visit.findUnique({
    where: { id: visitId },
    select: { id: true, branchId: true, closedAt: true, closedByName: true, totalSatang: true },
  });
  if (!visit) return fail("notFound");
  if (!visit.closedAt) return fail("notClosed");
  const closedAt = visit.closedAt;
  const reopened = await db.$transaction(async (tx) => {
    const { count } = await tx.visit.updateMany({
      where: { id: visitId, closedAt },
      data: { closedAt: null, closedByStaffId: null, closedByName: null, totalSatang: null, noRepairReason: null },
    });
    if (count !== 1) return false;
    await tx.visitReopening.create({
      data: {
        workshopId: manager.workshopId,
        branchId: visit.branchId,
        visitId,
        reason,
        reopenedByStaffId: manager.staffId,
        reopenedByName: manager.name,
        closedAt,
        closedByName: visit.closedByName,
        totalSatang: visit.totalSatang as number | null,
      },
    });
    return true;
  });
  return reopened ? { ok: true } : fail("notClosed");
}

/** The reopenings of a Visit, newest first. */
export function listReopenings(db: StaffDb, visitId: string) {
  return db.visitReopening.findMany({
    where: { visitId },
    orderBy: { createdAt: "desc" },
    select: { id: true, reason: true, reopenedByName: true, createdAt: true, closedAt: true, totalSatang: true },
  });
}
