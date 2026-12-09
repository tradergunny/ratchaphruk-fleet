"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/blocks/action-form";
import { createCooperative } from "@/lib/cars";
import { setOilChangeInterval, setOilChangeTypes } from "@/lib/oil-change";
import { actorOf, tenantContext } from "@/lib/session";
import {
  createBranch,
  createStaff,
  renameBranch,
  revokeTablet,
  setBranchActive,
  setPassword,
  setPin,
  setStaffActive,
  type AdminResult,
} from "@/lib/staff-admin";

// The Manager's settings. Each action checks the permission first; the
// database client it gets back (lib/access.ts) would refuse anyway.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

function done(result: AdminResult): FormState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings", "layout");
  return { ok: true };
}

export async function addBranch(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("branch.manage");
  const result = await createBranch(db, session.workshopId, text(formData, "name"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings", "layout");
  redirect(`/settings/branches/${result.id}`);
}

export async function renameBranchAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("branch.manage");
  return done(await renameBranch(db, text(formData, "branchId"), text(formData, "name")));
}

export async function setBranchActiveAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { db } = await tenantContext("branch.manage");
  return done(
    await setBranchActive(db, text(formData, "branchId"), text(formData, "active") === "true"),
  );
}

export async function addStaff(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("staff.manage");
  return done(
    await createStaff(db, session.workshopId, {
      branchId: text(formData, "branchId"),
      name: text(formData, "name"),
      role: text(formData, "role"),
      pin: text(formData, "pin"),
      email: text(formData, "email"),
      password: text(formData, "password"),
    }),
  );
}

export async function setPinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("staff.manage");
  return done(await setPin(db, text(formData, "staffId"), text(formData, "pin")));
}

export async function setPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("staff.manage");
  return done(await setPassword(db, text(formData, "staffId"), text(formData, "password")));
}

export async function setStaffActiveAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { db } = await tenantContext("staff.manage");
  return done(
    await setStaffActive(db, text(formData, "staffId"), text(formData, "active") === "true"),
  );
}

export async function revokeTabletAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("tablet.manage");
  const result = await revokeTablet(db, text(formData, "tabletId"));
  if (result.ok) revalidatePath("/tablet-setup");
  return done(result);
}

export async function addCooperative(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("cooperative.manage");
  const result = await createCooperative(db, session.workshopId, text(formData, "name"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings", "layout");
  return { ok: true };
}

export async function setOilChangeIntervalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session } = await tenantContext("workshop.settings");
  const result = await setOilChangeInterval(actorOf(session), text(formData, "intervalKm"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/settings", "layout");
  revalidatePath("/appointments/oil-changes");
  return { ok: true };
}

export async function setOilChangeTypesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { db } = await tenantContext("workshop.settings");
  await setOilChangeTypes(
    db,
    formData.getAll("repairTypeId").map(String),
  );
  revalidatePath("/settings", "layout");
  revalidatePath("/appointments/oil-changes");
  return { ok: true };
}
