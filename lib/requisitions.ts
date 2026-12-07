import { AccessError, forStaff, type Actor, type StaffDb } from "@/lib/access";
import type { RequisitionStatus } from "@/lib/generated/prisma/enums";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { openVisitsOfCars } from "@/lib/visits";

/**
 * Parts Requisitions, step 1 of the parts flow (issue 17; decisions 24 and
 * 25; CONTEXT.md: Parts Requisition).
 *
 * A Mechanic asks the parts room of their own Branch for parts: for one
 * piece of work on a car's open Visit, or "for the workshop" with no car.
 * Each part is its own row, picked from the Parts List or typed. Nothing
 * here carries a price.
 *
 * Everything goes through the person's own client (lib/access.ts), which
 * keeps a Mechanic to their own Branch's Visits and work. Its rows sit in
 * Branch-scoped tables, which a non-Manager cannot reach through a
 * relation, so the lists below read each table directly and put the rows
 * together here.
 *
 * Mistakes a person can make come back as an error KEY from messages
 * (errors.*).
 */

export type RequisitionError =
  | "notFound"
  | "visitClosed"
  | "noLines"
  | "tooManyLines"
  | "invalidQuantity"
  | "partNameRequired"
  | "nameTooLong";

export type RequisitionResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: RequisitionError };

/** Who is asking: their client's Actor, plus who they are. */
export type Requester = Actor & { staffId: string; name: string };

/** One part asked for: from the Parts List, or typed. */
export type LineInput = { partId?: string; name?: string; quantity: number };

const MAX_LINES = 30;
const MAX_QUANTITY = 999;
const MAX_NAME = 120;
/** How many of a Mechanic's own requisitions their screen shows. */
export const MY_REQUISITIONS = 10;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: RequisitionError) => ({ ok: false, error }) as const;

/**
 * Send a requisition to the parts room. With `workItemId` it is for that
 * piece of work, whose Visit must still be open; without, it is for the
 * workshop.
 */
export async function createRequisition(
  requester: Requester,
  input: { workItemId?: string; lines: LineInput[] },
): Promise<RequisitionResult<{ id: string }>> {
  if (!can(requester.role, "requisition.create") || !requester.branchId) {
    throw new AccessError(`a ${requester.role} cannot make a Parts Requisition`);
  }
  const db = forStaff(requester);

  let forCar: { visitId: string; workItemId: string } | null = null;
  if (input.workItemId) {
    const item = await db.workItem.findUnique({
      where: { id: input.workItemId },
      select: { id: true, visitId: true },
    });
    if (!item) return fail("notFound");
    const visit = await db.visit.findUnique({ where: { id: item.visitId }, select: { closedAt: true } });
    if (!visit) return fail("notFound");
    if (visit.closedAt) return fail("visitClosed");
    forCar = { visitId: item.visitId, workItemId: item.id };
  }

  if (input.lines.length === 0) return fail("noLines");
  if (input.lines.length > MAX_LINES) return fail("tooManyLines");
  const lines: { partId: string | null; name: string; quantity: number }[] = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_QUANTITY) {
      return fail("invalidQuantity");
    }
    if (line.partId) {
      const part = await db.part.findUnique({ where: { id: line.partId }, select: { id: true, name: true } });
      if (!part) return fail("notFound");
      lines.push({ partId: part.id, name: part.name, quantity: line.quantity });
    } else {
      const name = squash(line.name ?? "");
      if (!name) return fail("partNameRequired");
      if (name.length > MAX_NAME) return fail("nameTooLong");
      lines.push({ partId: null, name, quantity: line.quantity });
    }
  }

  const branchId = requester.branchId;
  const id = await db.$transaction(async (tx) => {
    const requisition = await tx.partsRequisition.create({
      data: {
        workshopId: requester.workshopId,
        branchId,
        visitId: forCar?.visitId ?? null,
        workItemId: forCar?.workItemId ?? null,
        requestedByStaffId: requester.staffId,
        requestedByName: requester.name,
      },
      select: { id: true },
    });
    for (const [position, line] of lines.entries()) {
      await tx.requisitionLine.create({
        data: { workshopId: requester.workshopId, branchId, requisitionId: requisition.id, position, ...line },
      });
    }
    return requisition.id;
  });
  return { ok: true, id };
}

// ------------------------------------------------------------ the car

/**
 * Can parts be asked for on the car with this plate, here? Only when it has
 * an open Visit at this person's Branch: a car not yet checked in goes to
 * the counter first (issue 17). Where it is open at another Branch, say so.
 */
export async function carForRequisition(db: StaffDb, workshopId: string, typed: string) {
  const plate = normalizePlate(typed);
  if (!plate) return null;
  const car = await db.car.findUnique({
    where: { workshopId_plate: { workshopId, plate } },
    select: { id: true, plate: true },
  });
  if (!car) return { state: "unknown" as const, plate };
  const here = await db.visit.findFirst({ where: { carId: car.id, closedAt: null }, select: { id: true } });
  if (here) return { state: "open" as const, plate: car.plate, visitId: here.id };
  // Whether it is in at another Branch: see lib/visits.ts.
  const elsewhere = (await openVisitsOfCars(workshopId, [car.id])).get(car.id);
  if (elsewhere) return { state: "otherBranch" as const, plate: car.plate, branchName: elsewhere.branchName };
  return { state: "notCheckedIn" as const, plate: car.plate };
}

// ----------------------------------------------------------------- lists

export type RequisitionHead = {
  id: string;
  branchId: string;
  visitId: string | null;
  workItemId: string | null;
  requestedByStaffId: string;
  requestedByName: string;
  status: RequisitionStatus;
  createdAt: Date;
  handedOverByName: string | null;
  handedOverAt: Date | null;
  receivedByStaffId: string | null;
  receivedByName: string | null;
  signedAt: Date | null;
};

export const HEAD = {
  id: true,
  branchId: true,
  visitId: true,
  workItemId: true,
  requestedByStaffId: true,
  requestedByName: true,
  status: true,
  createdAt: true,
  handedOverByName: true,
  handedOverAt: true,
  receivedByStaffId: true,
  receivedByName: true,
  signedAt: true,
} as const;

/** Each requisition with its rows, its car and Visit number, and its piece of work. */
export async function describe(db: StaffDb, heads: RequisitionHead[]) {
  const ids = heads.map((head) => head.id);
  const visitIds = [...new Set(heads.flatMap((head) => (head.visitId ? [head.visitId] : [])))];
  const workIds = [...new Set(heads.flatMap((head) => (head.workItemId ? [head.workItemId] : [])))];
  // One after another: the local dev database mixes up simultaneous queries.
  const lines = ids.length
    ? await db.requisitionLine.findMany({
        where: { requisitionId: { in: ids } },
        orderBy: { position: "asc" },
        select: {
          id: true,
          requisitionId: true,
          partId: true,
          name: true,
          quantity: true,
          givenPartId: true,
          givenName: true,
          givenQuantity: true,
        },
      })
    : [];
  const visits = visitIds.length
    ? await db.visit.findMany({
        where: { id: { in: visitIds } },
        select: { id: true, number: true, car: { select: { plate: true } } },
      })
    : [];
  const work = workIds.length
    ? await db.workItem.findMany({ where: { id: { in: workIds } }, select: { id: true, title: true } })
    : [];
  const visitOf = new Map(visits.map((visit) => [visit.id, visit]));
  const workOf = new Map(work.map((item) => [item.id, item.title]));
  return heads.map((head) => {
    const visit = head.visitId ? visitOf.get(head.visitId) : undefined;
    return {
      ...head,
      plate: visit?.car.plate ?? null,
      visitNumber: visit?.number ?? null,
      workTitle: head.workItemId ? (workOf.get(head.workItemId) ?? null) : null,
      lines: lines.filter((line) => line.requisitionId === head.id),
    };
  });
}

export type RequisitionView = Awaited<ReturnType<typeof describe>>[number];

/** A Mechanic's own latest requisitions, newest first, with where each stands. */
export async function myRequisitions(db: StaffDb, staffId: string) {
  const heads = await db.partsRequisition.findMany({
    where: { requestedByStaffId: staffId },
    orderBy: { createdAt: "desc" },
    take: MY_REQUISITIONS,
    select: HEAD,
  });
  return describe(db, heads);
}

/**
 * The parts room's queue: this Branch's requisitions not yet signed for,
 * oldest first. Those still to hand over, then those waiting for the
 * Mechanic's signature.
 */
export async function waitingRequisitions(db: StaffDb) {
  const heads = await db.partsRequisition.findMany({
    where: { status: { in: ["WAITING", "HANDED_OVER"] } },
    orderBy: { createdAt: "asc" },
    select: HEAD,
  });
  return describe(db, heads);
}

/** Every requisition on one Visit, oldest first: what the counter checks before closing it. */
export async function visitRequisitions(db: StaffDb, visitId: string) {
  const heads = await db.partsRequisition.findMany({
    where: { visitId },
    orderBy: { createdAt: "asc" },
    select: HEAD,
  });
  return describe(db, heads);
}

/** How many signed requisitions the counter's list shows. */
export const RECENT_SIGNED = 30;

/**
 * The counter's list (issue 23): every requisition not yet signed for,
 * oldest first, then the latest signed ones, newest first. A Clerk sees
 * their Branch; a Manager every Branch (lib/access.ts).
 */
export async function counterRequisitions(db: StaffDb) {
  // One after another: the local dev database mixes up simultaneous queries.
  const open = await waitingRequisitions(db);
  const signed = await describe(
    db,
    await db.partsRequisition.findMany({
      where: { status: "SIGNED" },
      orderBy: { signedAt: "desc" },
      take: RECENT_SIGNED,
      select: HEAD,
    }),
  );
  return { open, signed };
}

/** One requisition, as its own page shows it; null when out of reach. */
export async function getRequisition(db: StaffDb, id: string) {
  const head = await db.partsRequisition.findUnique({ where: { id }, select: { ...HEAD, signature: true } });
  if (!head) return null;
  const { signature, ...rest } = head;
  const [described] = await describe(db, [rest]);
  return { ...described!, signature };
}

/** The work on a Visit and which pieces already have a requisition, for picking what parts are for. */
export async function requisitionCounts(db: StaffDb, visitId: string) {
  const rows = await db.partsRequisition.groupBy({
    by: ["workItemId"],
    where: { visitId },
    _count: { _all: true },
  });
  return new Map(rows.flatMap((row) => (row.workItemId ? [[row.workItemId, row._count._all] as const] : [])));
}
