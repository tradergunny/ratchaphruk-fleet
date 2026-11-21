import bcrypt from "bcryptjs";
import type { StaffDb } from "@/lib/access";
import { isUniqueViolation } from "@/lib/db-errors";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { BRANCH_ROLES, isPinRole } from "@/lib/permissions";
import { hashPin, isValidPin } from "@/lib/pin";
import { hashTabletToken, mintTabletToken } from "@/lib/tablet";

/**
 * What a Manager does to Branches, staff, PINs and Tablets (issue 12). Every
 * function takes the caller's own forStaff() client, so the rules of
 * lib/access.ts apply: a Clerk calling one of these gets an AccessError from
 * the data layer even if a screen forgot to check.
 *
 * Each returns an error KEY from messages (errors.*) rather than throwing for
 * the mistakes a person can make at a form.
 */

export type AdminError =
  | "required"
  | "nameTooLong"
  | "branchNameTaken"
  | "invalidRole"
  | "invalidPin"
  | "invalidEmail"
  | "emailTaken"
  | "passwordTooShort"
  | "notFound"
  | "branchClosed"
  | "notPinRole"
  | "notEmailRole";

export type AdminResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: AdminError };

const fail = (error: AdminError) => ({ ok: false, error }) as const;

const MAX_NAME = 80;
export const MIN_PASSWORD = 10;

function cleanName(input: string): string | AdminError {
  const name = input.trim().replace(/\s+/g, " ");
  if (!name) return "required";
  if (name.length > MAX_NAME) return "nameTooLong";
  return name;
}

const isError = (value: string): value is AdminError =>
  value === "required" || value === "nameTooLong";

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 200;

// ----------------------------------------------------------------- Branches

export async function createBranch(
  db: StaffDb,
  workshopId: string,
  nameInput: string,
): Promise<AdminResult<{ id: string }>> {
  const name = cleanName(nameInput);
  if (isError(name)) return fail(name);
  try {
    const branch = await db.branch.create({ data: { workshopId, name }, select: { id: true } });
    return { ok: true, id: branch.id };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("branchNameTaken");
    throw error;
  }
}

export async function renameBranch(
  db: StaffDb,
  branchId: string,
  nameInput: string,
): Promise<AdminResult> {
  const name = cleanName(nameInput);
  if (isError(name)) return fail(name);
  try {
    const { count } = await db.branch.updateMany({ where: { id: branchId }, data: { name } });
    return count === 1 ? { ok: true } : fail("notFound");
  } catch (error) {
    if (isUniqueViolation(error)) return fail("branchNameTaken");
    throw error;
  }
}

/** Closing a Branch signs its staff out at their next request (lib/sign-in.ts). */
export async function setBranchActive(
  db: StaffDb,
  branchId: string,
  active: boolean,
): Promise<AdminResult> {
  const { count } = await db.branch.updateMany({ where: { id: branchId }, data: { active } });
  return count === 1 ? { ok: true } : fail("notFound");
}

// -------------------------------------------------------------------- Staff

export type NewStaff = {
  branchId: string;
  name: string;
  role: string;
  /** Mechanic or Storekeeper. */
  pin?: string;
  /** Clerk or Sales. */
  email?: string;
  password?: string;
};

/**
 * Add a Clerk, Mechanic, Storekeeper or Sales person to a Branch. A Mechanic
 * or Storekeeper gets a PIN and no login; a Clerk or Sales person gets an
 * email login and no PIN.
 */
export async function createStaff(
  db: StaffDb,
  workshopId: string,
  input: NewStaff,
): Promise<AdminResult<{ id: string }>> {
  const name = cleanName(input.name);
  if (isError(name)) return fail(name);
  if (!(BRANCH_ROLES as readonly string[]).includes(input.role)) return fail("invalidRole");
  const role = input.role as StaffRole;

  const branch = await db.branch.findUnique({
    where: { id: input.branchId },
    select: { active: true },
  });
  if (!branch) return fail("notFound");
  if (!branch.active) return fail("branchClosed");

  if (isPinRole(role)) {
    const pin = input.pin ?? "";
    if (!isValidPin(pin)) return fail("invalidPin");
    const staff = await db.staff.create({
      data: {
        workshopId,
        branchId: input.branchId,
        name,
        role,
        pinHash: await hashPin(pin),
        pinSetAt: new Date(),
      },
      select: { id: true },
    });
    return { ok: true, id: staff.id };
  }

  const email = (input.email ?? "").trim().toLowerCase();
  const password = input.password ?? "";
  if (!isEmail(email)) return fail("invalidEmail");
  if (password.length < MIN_PASSWORD) return fail("passwordTooShort");
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    // Staff and its login are made together or not at all.
    const id = await db.$transaction(async (tx) => {
      const staff = await tx.staff.create({
        data: { workshopId, branchId: input.branchId, name, role },
        select: { id: true },
      });
      await tx.user.create({ data: { workshopId, staffId: staff.id, email, passwordHash } });
      return staff.id;
    });
    return { ok: true, id };
  } catch (error) {
    if (isUniqueViolation(error)) return fail("emailTaken");
    throw error;
  }
}

/** Set or reset a PIN. A new PIN also clears a lock. */
export async function setPin(db: StaffDb, staffId: string, pin: string): Promise<AdminResult> {
  if (!isValidPin(pin)) return fail("invalidPin");
  const staff = await db.staff.findUnique({ where: { id: staffId }, select: { role: true } });
  if (!staff) return fail("notFound");
  if (!isPinRole(staff.role)) return fail("notPinRole");
  await db.staff.update({
    where: { id: staffId },
    data: {
      pinHash: await hashPin(pin),
      pinSetAt: new Date(),
      pinFailedCount: 0,
      pinLockedUntil: null,
    },
  });
  return { ok: true };
}

export async function setPassword(
  db: StaffDb,
  staffId: string,
  password: string,
): Promise<AdminResult> {
  if (password.length < MIN_PASSWORD) return fail("passwordTooShort");
  const user = await db.user.findUnique({
    where: { staffId },
    select: { id: true, staff: { select: { role: true } } },
  });
  if (!user) return fail("notFound");
  if (isPinRole(user.staff.role)) return fail("notEmailRole");
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(password, 10) },
  });
  return { ok: true };
}

/** Deactivating someone signs them out at their next request. */
export async function setStaffActive(
  db: StaffDb,
  staffId: string,
  active: boolean,
): Promise<AdminResult> {
  // Managers are not managed here: a Manager cannot lock the last one out.
  const { count } = await db.staff.updateMany({
    where: { id: staffId, role: { in: [...BRANCH_ROLES] } },
    data: { active },
  });
  return count === 1 ? { ok: true } : fail("notFound");
}

// ------------------------------------------------------------------ Tablets

/**
 * Set a browser up as a Branch's Tablet. Returns the secret for that
 * browser's cookie; only its hash is stored. A Clerk can only do this for
 * their own Branch, which lib/access.ts enforces whatever `branchId` says.
 */
export async function pairTablet(
  db: StaffDb,
  actor: { workshopId: string; staffId: string },
  branchId: string,
  nameInput: string,
): Promise<AdminResult<{ token: string }>> {
  const name = cleanName(nameInput);
  if (isError(name)) return fail(name);
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { active: true } });
  if (!branch) return fail("notFound");
  if (!branch.active) return fail("branchClosed");

  const token = mintTabletToken();
  await db.tablet.create({
    data: {
      workshopId: actor.workshopId,
      branchId,
      name,
      tokenHash: hashTabletToken(token),
      pairedByStaffId: actor.staffId,
    },
  });
  return { ok: true, token };
}

/** Turn a Tablet back into an ordinary browser, from anywhere. */
export async function revokeTablet(db: StaffDb, tabletId: string): Promise<AdminResult> {
  const { count } = await db.tablet.updateMany({
    where: { id: tabletId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count === 1 ? { ok: true } : fail("notFound");
}
