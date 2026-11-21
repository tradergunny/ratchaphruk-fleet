import bcrypt from "bcryptjs";
import { isValidPin, PIN_LENGTH } from "@/lib/pin-format";
import type { TenantDb } from "@/lib/tenant";

/**
 * The PIN a Mechanic or Storekeeper types on a Branch's Tablet after tapping
 * their name (decision 23). Issue 18 reuses verifyPin() when a Mechanic signs
 * for parts.
 *
 * A PIN is exactly four digits, so the pad can accept it on the fourth tap
 * with no "enter" key: switching person has to take a few seconds. Four
 * digits is weak on its own, so two things stand in front of it. The pad only
 * exists on a Tablet a Manager or Clerk has set up (lib/tablet.ts), and five
 * wrong PINs in a row lock that person out for five minutes. A new PIN from a
 * Manager clears the lock.
 */

export { PIN_LENGTH, isValidPin };
export const PIN_MAX_FAILURES = 5;
export const PIN_LOCK_MS = 5 * 60 * 1000;

export const hashPin = (pin: string) => bcrypt.hash(pin, 10);

export type PinResult =
  | { ok: true }
  /** `lockedUntil` is set when this attempt, or an earlier one, locked the PIN. */
  | { ok: false; reason: "wrong" | "locked" | "unavailable"; lockedUntil?: Date };

/**
 * Check one person's PIN and keep the count of wrong attempts.
 *
 * `db` is a Workshop-wide client on purpose: this runs before anyone is
 * signed in, and it reads the PIN hash, which forStaff() never returns. The
 * caller decides WHO may be checked (their Branch, their role); this only
 * answers whether the PIN is right.
 */
export async function verifyPin(
  db: Pick<TenantDb, "staff">,
  staffId: string,
  pin: string,
  now = new Date(),
): Promise<PinResult> {
  const staff = await db.staff.findUnique({
    where: { id: staffId },
    select: { active: true, pinHash: true, pinFailedCount: true, pinLockedUntil: true },
  });
  if (!staff || !staff.active || !staff.pinHash) return { ok: false, reason: "unavailable" };

  if (staff.pinLockedUntil && staff.pinLockedUntil > now) {
    return { ok: false, reason: "locked", lockedUntil: staff.pinLockedUntil };
  }
  if (staff.pinLockedUntil) {
    // An old lock has run out: the count starts again.
    await db.staff.updateMany({
      where: { id: staffId, pinLockedUntil: staff.pinLockedUntil },
      data: { pinFailedCount: 0, pinLockedUntil: null },
    });
  }

  // Count the attempt BEFORE checking it, in one atomic statement, so that
  // guesses sent at the same moment cannot all be checked against one count.
  // The count is NOT reset when the lock is set, for the same reason: a guess
  // already on its way then finds a count over the limit, not a fresh one.
  const { pinFailedCount: attempt } = await db.staff.update({
    where: { id: staffId },
    data: { pinFailedCount: { increment: 1 } },
    select: { pinFailedCount: true },
  });
  const lock = async () => {
    // Set the lock unless one is already running; never make one longer.
    await db.staff.updateMany({
      where: { id: staffId, OR: [{ pinLockedUntil: null }, { pinLockedUntil: { lte: now } }] },
      data: { pinLockedUntil: new Date(now.getTime() + PIN_LOCK_MS) },
    });
    const { pinLockedUntil } = await db.staff.findUniqueOrThrow({
      where: { id: staffId },
      select: { pinLockedUntil: true },
    });
    return { ok: false, reason: "locked", lockedUntil: pinLockedUntil ?? undefined } as const;
  };
  if (attempt > PIN_MAX_FAILURES) return lock();

  if (isValidPin(pin) && (await bcrypt.compare(pin, staff.pinHash))) {
    await db.staff.update({
      where: { id: staffId },
      data: { pinFailedCount: 0, pinLockedUntil: null },
    });
    return { ok: true };
  }
  if (attempt >= PIN_MAX_FAILURES) return lock();
  return { ok: false, reason: "wrong" };
}
