"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/blocks/action-form";
import { createPart, setPartCounted, updatePart, type PartResult } from "@/lib/parts";
import { tenantContext } from "@/lib/session";

// Only a Manager changes the Parts List. The permission is checked first;
// the database client it gets back (lib/access.ts) would refuse anyway.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

function done(result: PartResult): FormState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/parts");
  return { ok: true };
}

export async function addPartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("parts.manage");
  return done(await createPart(db, session.workshopId, { name: text(formData, "name"), price: text(formData, "price") }));
}

export async function updatePartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("parts.manage");
  return done(
    await updatePart(db, text(formData, "partId"), { name: text(formData, "name"), price: text(formData, "price") }),
  );
}

/** Only a Manager chooses which parts' stock is counted (issue 61). */
export async function setCountedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("parts.manage");
  const result = await setPartCounted(db, text(formData, "partId"), text(formData, "counted") === "1");
  if (result.ok) revalidatePath("/stock");
  return done(result);
}
