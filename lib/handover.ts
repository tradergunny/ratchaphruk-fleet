import { AccessError, forStaff } from "@/lib/access";
import { can } from "@/lib/permissions";
import { verifyPin } from "@/lib/pin";
import { renderRequisitionPdf } from "@/lib/requisition-pdf";
import { getRequisition, type Requester } from "@/lib/requisitions";
import { cleanSignature } from "@/lib/signature";
import { forWorkshop } from "@/lib/tenant";

/**
 * Steps 2 to 4 of the parts flow (issue 18; decisions 26 and 27; CONTEXT.md:
 * Parts Requisition).
 *
 * The Storekeeper hands the parts over, after changing a quantity, swapping
 * an item, matching a typed name to the Parts List, or marking one as
 * unavailable (0). The request as first made is never touched: what was
 * handed over goes in its own columns beside it. Then the Mechanic, on the
 * same Tablet, taps their name, signs with a finger and types their PIN.
 * Only what was handed over and signed for counts as used. After signing,
 * the database itself refuses every change (see the migration).
 *
 * Both steps run as the signed-in Storekeeper, whose client keeps them to
 * their own Branch (lib/access.ts). The Mechanic's PIN is checked without
 * signing anyone in or out.
 *
 * Mistakes a person can make come back as an error KEY from messages
 * (errors.*).
 */

export type HandoverError =
  | "notFound"
  | "alreadySigned"
  | "notHandedOver"
  | "changed"
  | "invalidQuantity"
  | "partNameRequired"
  | "nameTooLong"
  | "notSigned"
  | "wrongPin"
  | "lockedPin";

export type HandoverResult = { ok: true } | { ok: false; error: HandoverError };

/**
 * What was handed over for one row. With neither `partId` nor `name`, the
 * part asked for. `quantity` 0 means it was not available.
 */
export type GivenInput = { lineId: string; partId?: string | null; name?: string; quantity: number };

const MAX_QUANTITY = 999;
const MAX_NAME = 120;

const squash = (input: string) => input.trim().replace(/\s+/g, " ");
const fail = (error: HandoverError) => ({ ok: false, error }) as const;

class Refused extends Error {
  constructor(readonly error: HandoverError) {
    super(error);
  }
}

function assertStorekeeper(keeper: Requester): asserts keeper is Requester & { branchId: string } {
  if (!can(keeper.role, "requisition.handle") || !keeper.branchId) {
    throw new AccessError(`a ${keeper.role} cannot hand parts over`);
  }
}

/**
 * The Storekeeper hands the parts over: every row of the requisition, once
 * each. It can be handed over again, corrected, until the Mechanic signs.
 */
export async function handOver(
  keeper: Requester,
  requisitionId: string,
  given: GivenInput[],
): Promise<HandoverResult> {
  assertStorekeeper(keeper);
  const db = forStaff(keeper);

  const requisition = await db.partsRequisition.findUnique({
    where: { id: requisitionId },
    select: { status: true },
  });
  if (!requisition) return fail("notFound");
  if (requisition.status === "SIGNED") return fail("alreadySigned");

  const lines = await db.requisitionLine.findMany({
    where: { requisitionId },
    select: { id: true, partId: true, name: true },
  });
  const byId = new Map(given.map((row) => [row.lineId, row]));
  if (byId.size !== given.length || byId.size !== lines.length || lines.some((line) => !byId.has(line.id))) {
    return fail("changed");
  }

  const rows: { id: string; givenPartId: string | null; givenName: string; givenQuantity: number }[] = [];
  for (const line of lines) {
    const row = byId.get(line.id)!;
    if (!Number.isInteger(row.quantity) || row.quantity < 0 || row.quantity > MAX_QUANTITY) {
      return fail("invalidQuantity");
    }
    if (row.partId && row.partId === line.partId) {
      // The part asked for, under the name it was asked for: a rename on the
      // Parts List since then is not a swap.
      rows.push({ id: line.id, givenPartId: line.partId, givenName: line.name, givenQuantity: row.quantity });
    } else if (row.partId) {
      const part = await db.part.findUnique({ where: { id: row.partId }, select: { id: true, name: true } });
      if (!part) return fail("notFound");
      rows.push({ id: line.id, givenPartId: part.id, givenName: part.name, givenQuantity: row.quantity });
    } else if (typeof row.name === "string") {
      const name = squash(row.name);
      if (!name) return fail("partNameRequired");
      if (name.length > MAX_NAME) return fail("nameTooLong");
      rows.push({ id: line.id, givenPartId: null, givenName: name, givenQuantity: row.quantity });
    } else {
      rows.push({ id: line.id, givenPartId: line.partId, givenName: line.name, givenQuantity: row.quantity });
    }
  }

  try {
    await db.$transaction(async (tx) => {
      // The requisition first: its row lock makes a signature arriving at
      // the same moment wait for this handover, then see it changed.
      const { count } = await tx.partsRequisition.updateMany({
        where: { id: requisitionId, status: { in: ["WAITING", "HANDED_OVER"] } },
        data: {
          status: "HANDED_OVER",
          handedOverByStaffId: keeper.staffId,
          handedOverByName: keeper.name,
          handedOverAt: new Date(),
        },
      });
      if (count !== 1) throw new Refused("alreadySigned");
      for (const { id, ...data } of rows) {
        await tx.requisitionLine.updateMany({ where: { id, requisitionId }, data });
      }
    });
  } catch (error) {
    if (error instanceof Refused) return fail(error.error);
    throw error;
  }
  return { ok: true };
}

/**
 * The Mechanics who may sign for parts on this Branch's Tablet: its active
 * Mechanics with a PIN, names only.
 *
 * Workshop-wide on purpose: the Storekeeper's own client cannot read staff
 * (lib/access.ts), and the Tablet already lists these same names to anyone
 * standing at it (lib/tablet.ts). Narrowed to the Branch by hand.
 */
export async function branchMechanics(workshopId: string, branchId: string) {
  return forWorkshop(workshopId).staff.findMany({
    where: { branchId, active: true, role: "MECHANIC", pinHash: { not: null } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/**
 * The Mechanic signs for what was handed over, on the Storekeeper's Tablet:
 * their name, a drawn signature and their PIN. `seen` is the handover time
 * the screen showed, so a signature never covers a handover changed after
 * the Mechanic looked at it.
 */
export async function signForParts(
  keeper: Requester,
  requisitionId: string,
  input: { mechanicId: string; pin: string; signature: unknown; seen: string },
): Promise<HandoverResult> {
  assertStorekeeper(keeper);
  // The drawing first, so a missing one never uses up a PIN attempt.
  const signature = cleanSignature(input.signature);
  if (!signature) return fail("notSigned");

  const db = forStaff(keeper);
  const requisition = await db.partsRequisition.findUnique({
    where: { id: requisitionId },
    select: { status: true, handedOverAt: true },
  });
  if (!requisition) return fail("notFound");
  if (requisition.status === "SIGNED") return fail("alreadySigned");
  if (requisition.status !== "HANDED_OVER" || !requisition.handedOverAt) return fail("notHandedOver");
  if (requisition.handedOverAt.toISOString() !== input.seen) return fail("changed");

  const mechanic = (await branchMechanics(keeper.workshopId, keeper.branchId)).find(
    (person) => person.id === input.mechanicId,
  );
  if (!mechanic) return fail("notFound");

  // The same check, and the same lock after five wrong PINs, as signing in
  // on the Tablet (lib/pin.ts).
  const pin = await verifyPin(forWorkshop(keeper.workshopId), mechanic.id, input.pin);
  if (!pin.ok) return fail(pin.reason === "locked" ? "lockedPin" : pin.reason === "wrong" ? "wrongPin" : "notFound");

  // The frozen PDF (issue 19), from the requisition as it stands now, saved
  // in the same write as the signature. If the handover changed meanwhile,
  // the write below finds nothing and the PDF is thrown away.
  const signedAt = new Date();
  const pdf = await frozenPdf(db, keeper, requisitionId, { receivedByName: mechanic.name, signedAt, signature });
  if (!pdf) return fail("changed");

  const { count } = await db.partsRequisition.updateMany({
    where: { id: requisitionId, status: "HANDED_OVER", handedOverAt: requisition.handedOverAt },
    data: {
      status: "SIGNED",
      receivedByStaffId: mechanic.id,
      receivedByName: mechanic.name,
      signedAt,
      signature,
      pdf: Buffer.from(pdf),
    },
  });
  return count === 1 ? { ok: true } : fail("changed");
}

/** The PDF of a requisition about to be signed; null if it is not ready to sign. */
async function frozenPdf(
  db: ReturnType<typeof forStaff>,
  keeper: Requester & { branchId: string },
  requisitionId: string,
  signed: { receivedByName: string; signedAt: Date; signature: string },
) {
  // One after another: the local dev database mixes up simultaneous queries.
  const view = await getRequisition(db, requisitionId);
  const workshop = await db.workshop.findUnique({ where: { id: keeper.workshopId }, select: { name: true } });
  const branch = await db.branch.findUnique({ where: { id: keeper.branchId }, select: { name: true } });
  if (!view || !workshop || !branch || !view.handedOverByName || !view.handedOverAt) return null;
  const lines = view.lines.map((line) =>
    line.givenName != null && line.givenQuantity != null
      ? { name: line.name, quantity: line.quantity, givenName: line.givenName, givenQuantity: line.givenQuantity }
      : null,
  );
  if (lines.some((line) => line == null)) return null;
  return renderRequisitionPdf({
    workshopName: workshop.name,
    branchName: branch.name,
    plate: view.plate,
    visitNumber: view.visitNumber,
    workTitle: view.workTitle,
    requestedByName: view.requestedByName,
    createdAt: view.createdAt,
    lines: lines as NonNullable<(typeof lines)[number]>[],
    handedOverByName: view.handedOverByName,
    handedOverAt: view.handedOverAt,
    ...signed,
  });
}
