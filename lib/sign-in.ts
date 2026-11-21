import bcrypt from "bcryptjs";
import { prismaUnscoped } from "@/lib/db";
import type { Locale, StaffRole } from "@/lib/generated/prisma/enums";
import { isPinRole } from "@/lib/permissions";
import { verifyPin, type PinResult } from "@/lib/pin";
import { resolveTablet } from "@/lib/tablet";
import { forWorkshop } from "@/lib/tenant";

/**
 * The two ways in, and the check that a session is still good. Kept apart
 * from auth.ts so tests can call them without Auth.js.
 *
 * - Email and password: Managers, Clerks and Sales.
 * - Name and PIN on a Branch's Tablet: Mechanics and Storekeepers.
 *
 * A role uses exactly one of the two. A Mechanic who somehow has a User row
 * still cannot sign in by email, and a Clerk cannot sign in by PIN.
 */

export type SignInVia = "password" | "pin";

export type SignedIn = {
  staffId: string;
  /** Null for a PIN sign-in: Mechanics and Storekeepers have no User. */
  userId: string | null;
  workshopId: string;
  branchId: string | null;
  role: StaffRole;
  name: string;
  via: SignInVia;
  /** The Tablet a PIN sign-in happened on. */
  tabletId: string | null;
  locale: Locale | null;
};

/** How long a PIN sign-in lasts on a shared Tablet: one long shift. */
export const PIN_SESSION_MS = 12 * 60 * 60 * 1000;

/**
 * Login by globally unique email, before a Workshop is known: the sanctioned
 * unscoped read (lib/db.ts).
 */
export async function signInWithPassword(
  emailInput: string,
  password: string,
): Promise<SignedIn | null> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !password) return null;

  const user = await prismaUnscoped.user.findUnique({
    where: { email },
    include: { staff: { include: { branch: { select: { active: true } } } } },
  });
  if (!user || !user.active) return null;
  const { staff } = user;
  if (!staff.active || isPinRole(staff.role)) return null;
  if (staff.branch && !staff.branch.active) return null;

  if (!(await bcrypt.compare(password, user.passwordHash))) return null;

  return {
    staffId: staff.id,
    userId: user.id,
    workshopId: user.workshopId,
    branchId: staff.branchId,
    role: staff.role,
    name: staff.name,
    via: "password",
    tabletId: null,
    locale: user.locale,
  };
}

export type PinSignIn =
  | { ok: true; signedIn: SignedIn }
  | { ok: false; reason: Extract<PinResult, { ok: false }>["reason"]; lockedUntil?: Date };

/**
 * Name and PIN on a Tablet. The Tablet's cookie decides the Workshop and the
 * Branch; the person tapped must be an active Mechanic or Storekeeper of
 * exactly that Branch. Every refusal that is not about the PIN itself is
 * "unavailable", so the pad never says who exists elsewhere.
 */
export async function signInWithPin(
  tabletToken: string | undefined,
  staffId: string,
  pin: string,
): Promise<PinSignIn> {
  const tablet = await resolveTablet(tabletToken);
  if (!tablet || !staffId) return { ok: false, reason: "unavailable" };

  const db = forWorkshop(tablet.workshopId);
  const staff = await db.staff.findUnique({
    where: { id: staffId },
    select: { id: true, name: true, role: true, active: true, branchId: true },
  });
  if (!staff || !staff.active || staff.branchId !== tablet.branchId || !isPinRole(staff.role)) {
    return { ok: false, reason: "unavailable" };
  }

  const result = await verifyPin(db, staff.id, pin);
  if (!result.ok) return result;

  return {
    ok: true,
    signedIn: {
      staffId: staff.id,
      userId: null,
      workshopId: tablet.workshopId,
      branchId: staff.branchId,
      role: staff.role,
      name: staff.name,
      via: "pin",
      tabletId: tablet.id,
      locale: null,
    },
  };
}

/**
 * Is this session still good, and what is this person's role and Branch NOW?
 * Called on every request (auth.ts), so that deactivating someone, moving
 * them, changing their role or revoking a Tablet takes effect at once rather
 * than when a cookie happens to expire.
 */
export async function currentStaff(session: {
  workshopId: string;
  staffId: string;
  via: SignInVia;
  tabletId: string | null;
}): Promise<{ role: StaffRole; branchId: string | null; name: string } | null> {
  const db = forWorkshop(session.workshopId);
  const staff = await db.staff.findUnique({
    where: { id: session.staffId },
    select: {
      name: true,
      role: true,
      active: true,
      branchId: true,
      branch: { select: { active: true } },
      user: { select: { active: true } },
    },
  });
  if (!staff || !staff.active) return null;
  if (staff.branch && !staff.branch.active) return null;

  if (session.via === "pin") {
    if (!isPinRole(staff.role) || !session.tabletId) return null;
    const tablet = await db.tablet.findUnique({
      where: { id: session.tabletId },
      select: { revokedAt: true, branchId: true },
    });
    if (!tablet || tablet.revokedAt || tablet.branchId !== staff.branchId) return null;
  } else {
    if (isPinRole(staff.role) || !staff.user?.active) return null;
  }

  return { role: staff.role, branchId: staff.branchId, name: staff.name };
}
