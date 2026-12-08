import { CalendarClock, MessageCircle, PenLine, Phone, PhoneCall, UserRound } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import type { Locale } from "@/i18n/config";
import { HALVES, type AppointmentState, type openAppointments } from "@/lib/appointments";
import { formatDate, formatDayMonth, formatWeekday, formatWeekdayShort, todayInput } from "@/lib/dates";
import type { HalfDay } from "@/lib/generated/prisma/enums";
import { INPUT_CLASS, ROW_BUTTON_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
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

/** "ศ. 11 ธ.ค. ช่วงบ่าย": the day, short, for a row that has no day heading over it. */
export async function shortWhen(day: Date, half: HalfDay, locale: Locale) {
  const t = await getTranslations("appointments");
  return t("when", { date: `${formatWeekdayShort(day, locale)} ${formatDayMonth(day, locale)}`, half: t(`halves.${half}`) });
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
 * One Appointment as one line: the car, the work, when, and where it stands.
 * Tapping the line opens who was invited and how they answered, and with
 * `actions` the forms to record a phone answer, rebook or cancel it.
 *
 * `waiting` is the line in the list of what waits for an answer: it names its
 * day and its next step is a filled button. `diary` sits under its day's
 * heading, so the half-day alone says when.
 */
export async function AppointmentRow({
  appointment: a,
  locale,
  showBranch,
  actions,
  list,
}: {
  appointment: ListedAppointment;
  locale: Locale;
  showBranch?: boolean;
  actions?: boolean;
  list: "waiting" | "diary";
}) {
  const t = await getTranslations("appointments");
  const min = todayInput();
  const answered = a.status === "CONFIRMED";
  const viaLine = (answered ? a.answeredVia : a.invitedVia) === "LINE";
  // The same person booking and taking the call is named once.
  const recorder = answered && !viaLine && a.answerRecordedByName !== a.createdByName ? a.answerRecordedByName : null;
  const waiting = list === "waiting";
  const NextIcon = a.state === "waiting" ? PhoneCall : CalendarClock;
  const line = (
    <>
      <PlateChip plate={a.car.plate} />
      <span className="order-3 flex min-w-0 basis-full flex-col gap-x-3 sm:order-none sm:flex-1 sm:basis-0 sm:flex-row sm:items-baseline">
        <span className="truncate font-medium">{a.work}</span>
        <span className="text-sm text-muted-foreground sm:flex-none">
          {waiting ? await shortWhen(a.day, a.half, locale) : t(`halves.${a.half}`)}
          {showBranch && ` · ${a.branchName}`}
        </span>
      </span>
      <span className="ml-auto flex-none">
        <StateBadge state={a.state} />
      </span>
    </>
  );
  return (
    <li className={cn(waiting && "rounded-[14px] bg-muted")}>
      <details className="group">
        <summary
          className={cn(
            "flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 marker:hidden [&::-webkit-details-marker]:hidden",
            waiting ? "px-3 py-2" : "px-1 py-2.5",
          )}
        >
          {line}
          {actions && (
            <span
              className={cn(
                ROW_BUTTON_CLASS,
                "group-open:hidden",
                waiting ? "order-4 w-full justify-center fill-primary sm:order-none sm:w-auto" : "bg-muted text-primary",
              )}
            >
              <NextIcon className="size-4" strokeWidth={1.75} aria-hidden />
              {a.state === "waiting" ? t("recordAnswer") : t("rebook")}
            </span>
          )}
        </summary>
        <div className={cn("flex flex-col gap-4 pb-4", waiting ? "px-3" : "mb-2 rounded-[14px] bg-muted px-3 pt-3")}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {a.problem && <span className="basis-full text-base text-foreground">{t("problem", { problem: a.problem })}</span>}
            {a.inviteeName ? (
              <Fact icon={UserRound} label={t(a.fromRequest ? "requests.askedBy" : "invitee", { name: a.inviteeName })}>
                {a.inviteeName}
              </Fact>
            ) : (
              <Fact icon={UserRound} label={a.fromRequest ? t("requests.askedBy", { name: "" }) : t("noInvitee")} />
            )}
            {answered ? (
              <Fact
                icon={viaLine ? MessageCircle : Phone}
                label={viaLine ? t("answeredLine") : t("answeredPhone", { name: a.answerRecordedByName ?? "" })}
              >
                {viaLine ? t("viaLine") : recorder ? `${t("viaPhone")} · ${recorder}` : t("viaPhone")}
              </Fact>
            ) : (
              <Fact icon={viaLine ? MessageCircle : Phone} label={viaLine ? t("invitedLine") : t("invitedPhone")} />
            )}
            <Fact icon={PenLine} label={t("madeBy", { name: a.createdByName })}>
              {a.createdByName}
            </Fact>
          </div>
          {actions && (
            <>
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
            </>
          )}
        </div>
      </details>
    </li>
  );
}
