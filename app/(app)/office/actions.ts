"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
import { clearFlag } from "@/lib/abandoned-cars";
import { settleMismatch } from "@/lib/office";
import { actorOf, requirePermission } from "@/lib/session";

/** The office settled a Contract Mismatch in its own program: it leaves the list. */
export async function settleMismatchAction(id: string): Promise<FormState> {
  const session = await requirePermission("office.lists");
  const result = await settleMismatch(actorOf(session), id);
  if (!result.ok) return { error: result.error };
  revalidatePath("/office");
  return { ok: true };
}

/** The office has dealt with a car a driver seemed to have left (issue 33): it leaves the list. */
export async function clearFlagAction(id: string): Promise<FormState> {
  const session = await requirePermission("office.lists");
  const result = await clearFlag({ ...actorOf(session), staffId: session.staffId, name: session.name }, id);
  if (!result.ok) return { error: result.error };
  revalidatePath("/office");
  return { ok: true };
}
