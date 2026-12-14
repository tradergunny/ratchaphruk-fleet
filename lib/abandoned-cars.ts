import { AccessError, forStaff, type Actor } from "@/lib/access";
import { isUniqueViolation } from "@/lib/db-errors";
import { can, type Permission } from "@/lib/permissions";

/**
 * A driver seems to have left a car (issue 33, ruled 2026-12-08): our
 * product only flags it to the office.
 *
 * - The counter (a Manager or a Clerk) marks the car, with a note of what
 *   they saw if they like. A car carries one flag at a time.
 * - The Manager sees every flagged car in a list (/office), with its
 *   Contract Holder in our records, and clears the flag once the office has
 *   dealt with it.
 * - Nothing here changes the car, its Contract Holder or any contract
 *   period. The cooperative's own program stays the official record of who
 *   holds a contract; the office changes it there.
 *
 * Every function checks the role first, and writes through the person's own
 * client, which refuses the table to anyone else (lib/access.ts).
 */

export type FlagError = "notFound" | "alreadyFlagged" | "noteTooLong";
export type FlagResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: FlagError };

/** The person flagging or clearing: copied onto the flag by name. */
export type Flagger = Actor & { staffId: string; name: string };

/**
 * Paused by the founder (2026-12-09): nobody has yet said how the workshop
 * finds out about an abandoned car or what it does then (issue 33). While
 * paused, no screen offers the flag or lists flagged cars. The table and the
 * functions stay, so turning it back on is this one line.
 */
export const ABANDONED_FLAGS_PAUSED = true;

export const NOTE_MAX = 500;

/** The most cars the Manager's list shows. */
export const FLAG_LIST_LIMIT = 200;

function assertMay(actor: Actor, permission: Permission) {
  if (!can(actor.role, permission)) throw new AccessError(`a ${actor.role} cannot use ${permission}`);
}

/** Mark that the driver seems to have left this car. */
export async function flagAbandoned(
  flagger: Flagger,
  carId: string,
  input: { note?: string } = {},
): Promise<FlagResult<{ id: string }>> {
  assertMay(flagger, "car.flagAbandoned");
  const note = (input.note ?? "").trim();
  if (note.length > NOTE_MAX) return { ok: false, error: "noteTooLong" };
  const db = forStaff(flagger);
  const car = await db.car.findUnique({ where: { id: carId }, select: { id: true } });
  if (!car) return { ok: false, error: "notFound" };
  try {
    const made = await db.abandonedCarFlag.create({
      data: {
        workshopId: flagger.workshopId,
        carId,
        note: note || null,
        flaggedByStaffId: flagger.staffId,
        flaggedByName: flagger.name,
      },
      select: { id: true },
    });
    return { ok: true, id: made.id };
  } catch (error) {
    // The partial unique index: someone else flagged it a moment ago.
    if (isUniqueViolation(error)) return { ok: false, error: "alreadyFlagged" };
    throw error;
  }
}

/** The car's flag the office has not cleared yet, or null. For the counter. */
export async function openFlag(actor: Actor, carId: string) {
  if (!can(actor.role, "car.flagAbandoned")) return null;
  return forStaff(actor).abandonedCarFlag.findFirst({
    where: { carId, clearedAt: null },
    select: { id: true, note: true, flaggedByName: true, createdAt: true },
  });
}

/**
 * Every car flagged and not yet cleared, oldest first: the office's to-do
 * list. With the car's Cooperative and its Contract Holder in our records,
 * which the office checks against its own program.
 */
export async function abandonedCars(manager: Actor) {
  assertMay(manager, "office.lists");
  const rows = await forStaff(manager).abandonedCarFlag.findMany({
    where: { clearedAt: null },
    orderBy: { createdAt: "asc" },
    take: FLAG_LIST_LIMIT,
    select: {
      id: true,
      note: true,
      flaggedByName: true,
      createdAt: true,
      car: {
        select: {
          id: true,
          plate: true,
          cooperative: { select: { name: true } },
          contractPeriods: { where: { endsOn: null }, select: { driver: { select: { name: true } } } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    note: row.note,
    flaggedByName: row.flaggedByName,
    flaggedAt: row.createdAt,
    carId: row.car.id,
    plate: row.car.plate,
    cooperativeName: row.car.cooperative.name,
    contractHolderName: row.car.contractPeriods[0]?.driver.name ?? null,
  }));
}

export type AbandonedCar = Awaited<ReturnType<typeof abandonedCars>>[number];

/**
 * The office has dealt with a flagged car, in the cooperative's own program
 * or by finding the driver: it leaves the list. Clearing one twice changes
 * nothing. The car can be flagged again later.
 */
export async function clearFlag(manager: Flagger, id: string): Promise<FlagResult> {
  assertMay(manager, "office.lists");
  const db = forStaff(manager);
  const found = await db.abandonedCarFlag.findUnique({ where: { id }, select: { id: true } });
  if (!found) return { ok: false, error: "notFound" };
  await db.abandonedCarFlag.updateMany({
    where: { id, clearedAt: null },
    data: { clearedAt: new Date(), clearedByStaffId: manager.staffId, clearedByName: manager.name },
  });
  return { ok: true };
}
