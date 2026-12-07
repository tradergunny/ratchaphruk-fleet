"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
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
