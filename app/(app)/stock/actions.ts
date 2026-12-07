"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
import { tenantContext, actorOf } from "@/lib/session";
import { recordStock } from "@/lib/stock";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

// The Storekeeper (at their own Branch) or the Manager records stock of a
// counted part coming in, an opening count, or a correction (issue 61).
export async function recordStockAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session } = await tenantContext("stock.record");
  const result = await recordStock(
    { ...actorOf(session), staffId: session.staffId, name: session.name },
    {
      branchId: text(formData, "branchId"),
      partId: text(formData, "partId"),
      kind: text(formData, "kind"),
      quantity: text(formData, "quantity"),
      day: text(formData, "day"),
      note: text(formData, "note"),
    },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/stock");
  revalidatePath("/parts");
  return { ok: true };
}
