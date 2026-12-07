import { MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { PlateChip } from "@/components/blocks/plate-chip";
import type { Locale } from "@/i18n/config";
import { HALVES, type AppointmentState, type openAppointments } from "@/lib/appointments";
import { formatDate, formatWeekday, todayInput } from "@/lib/dates";
import type { HalfDay } from "@/lib/generated/prisma/enums";
import { INPUT_CLASS } from "@/lib/ui";
import { cancelAction, phoneAnswerAction, rebookAction } from "./actions";

export type ListedAppointment = Awaited<ReturnType<typeof openAppointments>>[number];

const STATE_CLASS: Record<AppointmentState, string> = {
  waiting: "bg-warn/10 text-warn",
  confirmed: "bg-ok/10 text-ok",
  arrived: "bg-muted text-muted-foreground",
  missed: "bg-bad/10 text-bad",
  cancelled: "bg-muted text-muted-foreground",
};

/** "วันจันทร์ 8 ธ.ค. 2569 ช่วงเช้า" */
export async function whenLabel(day: Date, half: HalfDay, locale: Locale) {
  const t = await getTranslations("appointments");
  return t("when", { date: `${formatWeekday(day, locale)} ${formatDate(day, locale, "short")}`, half: t(`halves.${half}`) });
}

export async function StateBadge({ state }: { state: AppointmentState }) {
  const t = await getTranslations("appointments.states");
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${STATE_CLASS[state]}`}>
      {t(state)}
    </span>
  );
}

/** A day and a half-day, for the forms that set one. */
export async function SlotFields({ min }: { min: string }) {
  const t = await getTranslations("appointments");
  return (
    <>
      <Field label={t("day")} className="min-w-36 flex-none">
        <input type="date" name="day" required min={min} className={INPUT_CLASS} />
      </Field>
      <Field label={t("half")} className="min-w-32 flex-none">
        <select name="half" required defaultValue="MORNING" className={INPUT_CLASS}>
          {HALVES.map((half) => (
            <option key={half} value={half}>
              {t(`halves.${half}`)}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

/**
 * One Appointment in a list: the car, the day, the work, how the invitation
 * went and where it stands. With `actions`, the forms to record a phone
 * answer, rebook or cancel it.
 */
export async function AppointmentRow({
  appointment: a,
  locale,
  showBranch,
  actions,
}: {
  appointment: ListedAppointment;
  locale: Locale;
  showBranch?: boolean;
  actions?: boolean;
}) {
  const t = await getTranslations("appointments");
  const min = todayInput();
  const answered = a.status === "CONFIRMED";
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PlateChip plate={a.car.plate} />
        <span className="font-medium">{await whenLabel(a.day, a.half, locale)}</span>
        <StateBadge state={a.state} />
        {showBranch && <span className="text-sm text-muted-foreground">{a.branchName}</span>}
      </div>
      <p>{a.work}</p>
      {a.problem && <p className="text-sm text-muted-foreground">{t("problem", { problem: a.problem })}</p>}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>
          {a.fromRequest
            ? t("requests.askedBy", { name: a.inviteeName ?? "" })
            : a.inviteeName
              ? t("invitee", { name: a.inviteeName })
              : t("noInvitee")}
        </span>
        <span className="flex items-center gap-1">
          {(answered ? a.answeredVia : a.invitedVia) === "LINE" ? (
            <MessageCircle className="size-4" aria-hidden />
          ) : (
            <Phone className="size-4" aria-hidden />
          )}
          {answered
            ? a.answeredVia === "LINE"
              ? t("answeredLine")
              : t("answeredPhone", { name: a.answerRecordedByName ?? "" })
            : a.invitedVia === "LINE"
              ? t("invitedLine")
              : t("invitedPhone")}
        </span>
        <span>{t("madeBy", { name: a.createdByName })}</span>
      </p>
      {actions && (
        <details className="rounded-[12px] bg-muted px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-primary">
            {a.state === "waiting" ? t("recordAnswer") : t("rebook")}
          </summary>
          <div className="flex flex-col gap-4 py-3">
            {a.state === "waiting" && (
              <>
                <ActionForm action={phoneAnswerAction} submitLabel={t("accept")}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="answer" value="accept" />
                </ActionForm>
                <ActionForm action={phoneAnswerAction} submitLabel={t("otherDay")} variant="outline">
                  <p className="basis-full text-sm text-muted-foreground">{t("otherDayHint")}</p>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="answer" value="otherDay" />
                  <SlotFields min={min} />
                </ActionForm>
              </>
            )}
            <ActionForm action={rebookAction} submitLabel={t("rebook")} variant="outline">
              <p className="basis-full text-sm text-muted-foreground">{t("rebookHint")}</p>
              <input type="hidden" name="id" value={a.id} />
              <SlotFields min={min} />
            </ActionForm>
            <ActionForm action={cancelAction} submitLabel={t("cancel")} variant="destructive">
              <input type="hidden" name="id" value={a.id} />
            </ActionForm>
          </div>
        </details>
      )}
    </li>
  );
}
