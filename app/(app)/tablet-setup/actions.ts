"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { signOut } from "@/auth";
import type { FormState } from "@/components/blocks/action-form";
import { tenantContext } from "@/lib/session";
import { pairTablet, revokeTablet } from "@/lib/staff-admin";
import { resolveTablet, TABLET_COOKIE, TABLET_COOKIE_MAX_AGE } from "@/lib/tablet";

/**
 * Set THIS browser up as a Branch's Tablet: store the secret in a cookie,
 * then sign the Manager or Clerk out, so the tablet is left showing the name
 * list and not their account.
 */
export async function pairThisDevice(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("tablet.manage");
  const result = await pairTablet(
    db,
    session,
    // A Clerk has one Branch; whatever the form says, it is theirs.
    session.branchId ?? String(formData.get("branchId") ?? ""),
    String(formData.get("name") ?? ""),
  );
  if (!result.ok) return { error: result.error };

  (await cookies()).set(TABLET_COOKIE, result.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TABLET_COOKIE_MAX_AGE,
  });
  await signOut({ redirectTo: "/tablet" });
  return { ok: true };
}

/** Sign out and leave an already set-up Tablet on its name list. */
export async function openTablet() {
  await signOut({ redirectTo: "/tablet" });
}

/** Stop using THIS browser as a Tablet. */
export async function unpairThisDevice(): Promise<FormState> {
  const { db } = await tenantContext("tablet.manage");
  const store = await cookies();
  const token = store.get(TABLET_COOKIE)?.value;
  const paired = await resolveTablet(token);
  if (paired && token) {
    // Through the person's own client: a Clerk can only revoke a Tablet of
    // their own Branch. The cookie goes either way.
    const own = await db.tablet.findFirst({
      where: { id: paired.id },
      select: { id: true },
    });
    if (own) await revokeTablet(db, own.id);
  }
  store.delete(TABLET_COOKIE);
  revalidatePath("/tablet-setup");
  return { ok: true };
}
