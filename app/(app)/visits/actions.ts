"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { openVisit, type VisitError } from "@/lib/visits";

export type OpenVisitState = { error?: VisitError; lastMileageKm?: number };

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return value == null ? undefined : String(value);
};

/** Open a Visit, then back to the counter, where it is now in the list. */
export async function openVisitAction(_prev: OpenVisitState, formData: FormData): Promise<OpenVisitState> {
  const session = await requirePermission("visit.open");
  const result = await openVisit(
    {
      workshopId: session.workshopId,
      branchId: session.branchId,
      role: session.role,
      staffId: session.staffId,
      name: session.name,
    },
    {
      carId: text(formData, "carId") ?? "",
      branchId: text(formData, "branchId"),
      mileage: text(formData, "mileage"),
      missingReason: text(formData, "missingReason") || undefined,
      symptom: text(formData, "symptom") ?? "",
      broughtBy: text(formData, "broughtBy"),
      // Sent only when the Clerk said the recorded name is wrong.
      chargedName: text(formData, "chargedName"),
      confirmLowMileage: formData.get("confirmLowMileage") === "on",
      // Sent only when the Clerk ticked to do the Appointment's planned work.
      appointmentId: text(formData, "appointmentId") || undefined,
    },
  );
  if (!result.ok) return { error: result.error, lastMileageKm: result.lastMileageKm };
  revalidatePath("/");
  redirect(`/?opened=${result.number}`);
}
