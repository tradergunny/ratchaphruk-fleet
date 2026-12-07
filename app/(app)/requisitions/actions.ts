"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/blocks/action-form";
import { createRequisition, type LineInput } from "@/lib/requisitions";
import { requirePermission } from "@/lib/session";

/** Send a Parts Requisition, then home, where it shows as waiting. */
export async function createRequisitionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requirePermission("requisition.create");
  let lines: LineInput[];
  try {
    const parsed: unknown = JSON.parse(String(formData.get("lines") ?? "[]"));
    lines = (Array.isArray(parsed) ? parsed : []).map((line: Record<string, unknown>) => ({
      partId: typeof line.partId === "string" && line.partId ? line.partId : undefined,
      name: typeof line.name === "string" ? line.name : undefined,
      quantity: Number(line.quantity),
    }));
  } catch {
    return { error: "noLines" };
  }
  const result = await createRequisition(
    {
      workshopId: session.workshopId,
      branchId: session.branchId,
      role: session.role,
      staffId: session.staffId,
      name: session.name,
    },
    { workItemId: String(formData.get("workItemId") ?? "") || undefined, lines },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  redirect("/?sent=1");
}
