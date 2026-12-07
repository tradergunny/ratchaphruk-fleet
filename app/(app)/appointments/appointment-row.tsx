import { CalendarClock, MessageCircle, PenLine, Phone, UserRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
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

/** One fact under an Appointment: an icon and a word; the full phrase is its label. */
function Meta({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children?: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5" title={children ? label : undefined}>
      <Icon className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
      {children ? (
        <>
          <span className="sr-only">{label}</span>
          <span aria-hidden>{children}</span>
        </>
      ) : (
        label
      )}
    </span>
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
  const viaLine = (answered ? a.answeredVia : a.invitedVia) === "LINE";
  // The same person booking and taking the call is named once.
  const recorder = answered && !viaLine && a.answerRecordedByName !== a.createdByName ? a.answerRecordedByName : null;
  return (
    <li className="flex flex-col gap-2 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PlateChip plate={a.car.plate} />
        <span className="font-medium">{await whenLabel(a.day, a.half, locale)}</span>
        <StateBadge state={a.state} />
        {showBranch && <span className="text-sm text-muted-foreground">{a.branchName}</span>}
      </div>
      <p>
        {a.work}
        {a.problem && (
          <span className="text-muted-foreground" title={t("problem", { problem: a.problem })}>
            <span aria-hidden> · {a.problem}</span>
            <span className="sr-only"> {t("problem", { problem: a.problem })}</span>
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        {a.inviteeName ? (
          <Meta icon={UserRound} label={t(a.fromRequest ? "requests.askedBy" : "invitee", { name: a.inviteeName })}>
            {a.inviteeName}
          </Meta>
        ) : (
          <Meta icon={UserRound} label={a.fromRequest ? t("requests.askedBy", { name: "" }) : t("noInvitee")} />
        )}
        {answered ? (
          <Meta
            icon={viaLine ? MessageCircle : Phone}
            label={viaLine ? t("answeredLine") : t("answeredPhone", { name: a.answerRecordedByName ?? "" })}
          >
            {viaLine ? t("viaLine") : recorder ? `${t("viaPhone")} · ${recorder}` : t("viaPhone")}
          </Meta>
        ) : (
          <Meta icon={viaLine ? MessageCircle : Phone} label={viaLine ? t("invitedLine") : t("invitedPhone")} />
        )}
        <Meta icon={PenLine} label={t("madeBy", { name: a.createdByName })}>
          {a.createdByName}
        </Meta>
        {actions && (
          <details className="group ml-auto open:ml-0 open:basis-full open:rounded-[12px] open:bg-muted">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-sm font-medium text-primary marker:hidden hover:bg-ground group-open:bg-transparent [&::-webkit-details-marker]:hidden">
              <CalendarClock className="size-4" strokeWidth={1.75} aria-hidden />
              {a.state === "waiting" ? t("recordAnswer") : t("rebook")}
            </summary>
            <div className="flex flex-col gap-4 px-3 pb-3 text-base text-foreground">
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
      </div>
    </li>
  );
}
