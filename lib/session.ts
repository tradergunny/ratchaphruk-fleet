import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { forStaff, type Actor } from "@/lib/access";
import { can, homePath, type Permission } from "@/lib/permissions";

/**
 * The signed-in person, or a redirect to /login. Cached per request. The
 * role and Branch are today's, not the ones at sign-in: auth.ts re-reads them
 * on every request.
 */
export const requireSession = cache(async () => {
  const session = await auth();
  const user = session?.user;
  if (!user?.staffId || !user.workshopId || !user.role) redirect("/login");
  return {
    staffId: user.staffId,
    /** Null for a Mechanic or Storekeeper, who signs in with a PIN. */
    userId: user.userId,
    workshopId: user.workshopId,
    /** Null for a Manager. */
    branchId: user.branchId,
    role: user.role,
    via: user.via,
    name: user.name ?? "",
  };
});

export type AppSession = Awaited<ReturnType<typeof requireSession>>;

export const actorOf = (session: AppSession): Actor => ({
  workshopId: session.workshopId,
  branchId: session.branchId,
  role: session.role,
});

/**
 * The signed-in person, who must hold `permission`. Anyone else is sent to
 * their own home screen. Use it at the top of every page and server action
 * that is not for everyone.
 */
export async function requirePermission(permission: Permission) {
  const session = await requireSession();
  if (!can(session.role, permission)) redirect(homePath(session.role));
  return session;
}

/**
 * The database client for the signed-in person: their Workshop, their
 * Branch, their role's tables, and no prices unless their role sees them
 * (lib/access.ts).
 */
export async function tenantDb() {
  return forStaff(actorOf(await requireSession()));
}

/** Session + database client together, for server actions that need both. */
export async function tenantContext(permission?: Permission) {
  const session = permission ? await requirePermission(permission) : await requireSession();
  return { session, db: forStaff(actorOf(session)) };
}
