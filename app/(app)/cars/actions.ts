"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/blocks/action-form";
import {
  addRegularDriver,
  changeContractHolder,
  createCar,
  removeRegularDriver,
  type CarResult,
  type PersonInput,
} from "@/lib/cars";
import { ABANDONED_FLAGS_PAUSED, flagAbandoned } from "@/lib/abandoned-cars";
import { parseDateInput } from "@/lib/dates";
import { normalizePlate } from "@/lib/normalize";
import { actorOf, requirePermission, tenantContext } from "@/lib/session";

// The counter's changes to a car (issue 13). Each action checks the
// permission first; the database client it gets back (lib/access.ts) would
// refuse anyway.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

/** An existing Driver picked from the list, or the new person typed below it. */
function person(formData: FormData): PersonInput {
  const driverId = text(formData, "driverId");
  if (driverId) return { driverId };
  return {
    name: text(formData, "name"),
    phone: text(formData, "phone"),
    lineContact: text(formData, "lineContact"),
  };
}

function done(result: CarResult): FormState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  return { ok: true };
}

export async function createCarAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { session, db } = await tenantContext("car.manage");
  const result = await createCar(db, session.workshopId, {
    plate: text(formData, "plate"),
    province: text(formData, "province"),
    cooperativeId: text(formData, "cooperativeId"),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/");
  // Back to the search, now showing the new car.
  redirect(`/?plate=${encodeURIComponent(normalizePlate(result.plate))}`);
}

export async function changeContractHolderAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { session, db } = await tenantContext("car.manage");
  return done(
    await changeContractHolder(
      db,
      session.workshopId,
      text(formData, "carId"),
      person(formData),
      parseDateInput(text(formData, "startsOn")),
    ),
  );
}

export async function addRegularDriverAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { session, db } = await tenantContext("car.manage");
  return done(
    await addRegularDriver(db, session.workshopId, text(formData, "carId"), person(formData)),
  );
}

export async function removeRegularDriverAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { db } = await tenantContext("car.manage");
  return done(await removeRegularDriver(db, text(formData, "regularDriverId")));
}

/**
 * A driver seems to have left this car (issue 33): flag it to the office.
 * It changes nothing in the contract records.
 */
export async function flagAbandonedAction(carId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const session = await requirePermission("car.flagAbandoned");
  if (ABANDONED_FLAGS_PAUSED) return { error: "notFound" };
  const result = await flagAbandoned(
    { ...actorOf(session), staffId: session.staffId, name: session.name },
    carId,
    { note: text(formData, "note") },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath(`/cars/${carId}`);
  revalidatePath("/office");
  return { ok: true };
}
