"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { handOver, signForParts, type GivenInput, type HandoverError } from "@/lib/handover";
import { requirePermission } from "@/lib/session";

export type HandoverState = { error?: HandoverError };

async function keeper() {
  const session = await requirePermission("requisition.handle");
  return {
    workshopId: session.workshopId,
    branchId: session.branchId,
    role: session.role,
    staffId: session.staffId,
    name: session.name,
  };
}

/** The Storekeeper hands the parts over, as the screen set them. */
export async function handOverAction(requisitionId: string, given: unknown): Promise<HandoverState> {
  const rows: GivenInput[] = (Array.isArray(given) ? given : []).map((row: Record<string, unknown>) => ({
    lineId: String(row?.lineId ?? ""),
    partId: typeof row?.partId === "string" && row.partId ? row.partId : row?.partId === null ? null : undefined,
    name: typeof row?.name === "string" ? row.name : undefined,
    quantity: Number(row?.quantity),
  }));
  const result = await handOver(await keeper(), String(requisitionId), rows);
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  redirect(`/requisitions/${requisitionId}`);
}

/** The Mechanic signs for the parts on the Storekeeper's Tablet. */
export async function signAction(
  requisitionId: string,
  input: { mechanicId: string; pin: string; signature: string; seen: string },
): Promise<HandoverState> {
  const result = await signForParts(await keeper(), String(requisitionId), {
    mechanicId: String(input?.mechanicId ?? ""),
    pin: String(input?.pin ?? ""),
    signature: input?.signature,
    seen: String(input?.seen ?? ""),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  redirect(`/requisitions/${requisitionId}`);
}
