"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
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
