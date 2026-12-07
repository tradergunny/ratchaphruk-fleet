"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
import {
  closeVisit,
  closeWithoutRepair,
  reopenVisit,
  setPartPayer,
  setWorkPayer,
  setWorkPrice,
  type ClosingError,
  type Closer,
} from "@/lib/closing";
import type { Payer } from "@/lib/generated/prisma/enums";
import { MAX_PHOTO_BYTES } from "@/lib/photo-resize";
import { addPhoto, removePhoto, type PhotoError, type Photographer } from "@/lib/photos";
import { requirePermission } from "@/lib/session";
import { addWork, removeWork, updateWork, type Recorder, type WorkInput } from "@/lib/work";

async function recorder(): Promise<Recorder> {
  const session = await requirePermission("work.record");
  return {
    workshopId: session.workshopId,
    branchId: session.branchId,
    role: session.role,
    staffId: session.staffId,
    name: session.name,
  };
}

const workInput = (formData: FormData): WorkInput => ({
  repairTypeId: String(formData.get("repairTypeId") ?? "") || undefined,
  text: String(formData.get("text") ?? ""),
  note: String(formData.get("note") ?? ""),
});

const done = (visitId: string): FormState => {
  revalidatePath(`/visits/${visitId}`);
  revalidatePath("/");
  return { ok: true };
};

/** Add a piece of work to the Visit. */
export async function addWorkAction(visitId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const result = await addWork(await recorder(), visitId, workInput(formData));
  return result.ok ? done(visitId) : { error: result.error };
}

/** Change a piece of work. */
export async function updateWorkAction(
  visitId: string,
  workItemId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const result = await updateWork(await recorder(), workItemId, workInput(formData));
  return result.ok ? done(visitId) : { error: result.error };
}

/** Remove a piece of work. */
export async function removeWorkAction(visitId: string, workItemId: string): Promise<FormState> {
  const result = await removeWork(await recorder(), workItemId);
  return result.ok ? done(visitId) : { error: result.error };
}

// ------------------------------------------------------------ closing (issue 23)

/** What a closing action reports back: an error key, and for a warning how many. */
export type ClosingState = { ok?: boolean; error?: ClosingError; pending?: number };

async function closer(permission: "visit.close" | "visit.reopen" = "visit.close"): Promise<Closer> {
  const session = await requirePermission(permission);
  return {
    workshopId: session.workshopId,
    branchId: session.branchId,
    role: session.role,
    staffId: session.staffId,
    name: session.name,
  };
}

const settled = (visitId: string, result: { ok: boolean; error?: ClosingError; pending?: number }): ClosingState => {
  if (!result.ok) return { error: result.error, pending: result.pending };
  revalidatePath(`/visits/${visitId}`);
  revalidatePath("/");
  return { ok: true };
};

const isPayer = (value: string): value is Payer => value === "CONTRACT_HOLDER" || value === "COOPERATIVE";

/** Set the price of a piece of work, typed in baht. */
export async function setWorkPriceAction(visitId: string, workItemId: string, price: string): Promise<ClosingState> {
  return settled(visitId, await setWorkPrice(await closer(), workItemId, price));
}

/** Set who pays for a piece of work. */
export async function setWorkPayerAction(visitId: string, workItemId: string, payer: string): Promise<ClosingState> {
  if (!isPayer(payer)) return { error: "notFound" };
  return settled(visitId, await setWorkPayer(await closer(), workItemId, payer));
}

/** Set who pays for one part signed for. */
export async function setPartPayerAction(visitId: string, lineId: string, payer: string): Promise<ClosingState> {
  if (!isPayer(payer)) return { error: "notFound" };
  return settled(visitId, await setPartPayer(await closer(), lineId, payer));
}

/** Close the Visit; with requisitions still in the parts room, only once the Clerk goes ahead. */
export async function closeVisitAction(visitId: string, despitePending: boolean): Promise<ClosingState> {
  return settled(visitId, await closeVisit(await closer(), visitId, { despitePending }));
}

/** Close a Visit whose car left without a repair. */
export async function closeWithoutRepairAction(visitId: string, reason: string): Promise<ClosingState> {
  return settled(visitId, await closeWithoutRepair(await closer(), visitId, reason));
}

/** A Manager reopens a closed Visit. */
export async function reopenVisitAction(visitId: string, reason: string): Promise<ClosingState> {
  return settled(visitId, await reopenVisit(await closer("visit.reopen"), visitId, reason));
}

// ------------------------------------------------------------------ photos

/** What a photo action answers. */
export type PhotoState = { ok?: true; error?: PhotoError };

async function photographer(): Promise<Photographer> {
  const session = await requirePermission("photo.add");
  return {
    workshopId: session.workshopId,
    branchId: session.branchId,
    role: session.role,
    staffId: session.staffId,
    name: session.name,
  };
}

const photoDone = (visitId: string): PhotoState => {
  revalidatePath(`/visits/${visitId}`);
  return { ok: true };
};

/** Add one photo, already made smaller on the device, to the Visit. */
export async function addPhotoAction(visitId: string, formData: FormData): Promise<PhotoState> {
  const who = await photographer();
  const file = formData.get("photo");
  if (!(file instanceof Blob)) return { error: "photoInvalid" };
  if (file.size > MAX_PHOTO_BYTES) return { error: "photoTooLarge" };
  const result = await addPhoto(who, visitId, new Uint8Array(await file.arrayBuffer()));
  return result.ok ? photoDone(visitId) : { error: result.error };
}

/** Remove a photo while the Visit is open. */
export async function removePhotoAction(visitId: string, photoId: string): Promise<PhotoState> {
  const result = await removePhoto(await photographer(), photoId);
  return result.ok ? photoDone(visitId) : { error: result.error };
}
