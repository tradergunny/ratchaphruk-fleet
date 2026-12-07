"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/blocks/action-form";
import {
  cancelAppointment,
  makeAppointment,
  rebookAppointment,
  recordPhoneAnswer,
  type AppointmentError,
  type Booker,
} from "@/lib/appointments";
import { linePusher } from "@/lib/line-messages";
import { actorOf, tenantContext } from "@/lib/session";

// Making and changing Appointments (issue 29). Sales, the Clerk and the
// Manager; lib/access.ts refuses anyone else at the data layer. An
// invitation goes to LINE only with the channel's token (issue 32).

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

async function booker(): Promise<Booker> {
  const { session } = await tenantContext("appointment.make");
  return { ...actorOf(session), staffId: session.staffId, name: session.name };
}

const push = () => linePusher(process.env.LINE_CHANNEL_ACCESS_TOKEN);

export type MakeState = { error?: AppointmentError };

/** Make one, then back to the list, which says how the invitation went. */
export async function makeAppointmentAction(_prev: MakeState, formData: FormData): Promise<MakeState> {
  const result = await makeAppointment(
    await booker(),
    {
      carId: text(formData, "carId"),
      branchId: text(formData, "branchId") || undefined,
      day: text(formData, "day"),
      half: text(formData, "half"),
      repairTypeId: text(formData, "repairTypeId") || undefined,
      work: text(formData, "work"),
      problem: text(formData, "problem"),
    },
    push(),
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/appointments");
  redirect(`/appointments?made=${result.invitedVia === "LINE" ? "line" : "phone"}`);
}

const done = (result: { ok: true } | { ok: false; error: AppointmentError }): FormState => {
  if (!result.ok) return { error: result.error };
  revalidatePath("/appointments");
  revalidatePath("/");
  return { ok: true };
};

export async function phoneAnswerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const answer = text(formData, "answer") === "otherDay" ? "otherDay" : "accept";
  return done(
    await recordPhoneAnswer(await booker(), text(formData, "id"), {
      answer,
      day: text(formData, "day"),
      half: text(formData, "half"),
    }),
  );
}

export async function rebookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return done(
    await rebookAppointment(
      await booker(),
      text(formData, "id"),
      { day: text(formData, "day"), half: text(formData, "half") },
      push(),
    ),
  );
}

export async function cancelAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return done(await cancelAppointment(await booker(), text(formData, "id")));
}
