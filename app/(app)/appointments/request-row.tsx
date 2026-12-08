import { Clock, MessageCircle, Reply } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { PlateChip } from "@/components/blocks/plate-chip";
import type { Locale } from "@/i18n/config";
import type { pendingRequests } from "@/lib/appointment-requests";
import { formatDate, formatTime, todayInput } from "@/lib/dates";
import { INPUT_CLASS, ROW_BUTTON_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import type { RepairTypeOption } from "@/lib/work";
import { closeRequestAction, confirmRequestAction, offerDayAction } from "./actions";
import { shortWhen, SlotFields } from "./appointment-row";

export type ListedRequest = Awaited<ReturnType<typeof pendingRequests>>[number];

/** The work expected: a Repair Type, or typed. Either one is needed. */
async function WorkFields({ repairTypes }: { repairTypes: RepairTypeOption[] }) {
  const t = await getTranslations("appointments");
  const groups = [...new Set(repairTypes.map((type) => type.group))];
  return (
    <>
      <Field label={t("work")} className="min-w-48 flex-1">
        <select name="repairTypeId" defaultValue="" className={INPUT_CLASS}>
          <option value="">{t("chooseWork")}</option>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {repairTypes
                .filter((type) => type.group === group)
                .map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label={t("typeWork")} className="min-w-48 flex-1">
        <input
          name="work"
          maxLength={120}
          autoComplete="off"
          placeholder={t("typeWorkPlaceholder")}
          className={INPUT_CLASS}
        />
      </Field>
    </>
  );
}

/**
 * A driver's own request from LINE (issue 30) as one line in the list of
 * what waits for an answer: the car, the problem and the day asked for.
 * Tapping it opens who asked, and the forms to confirm it, offer another day,
 * or close it.
 */
export async function RequestRow({
  request: r,
  locale,
  showBranch,
  repairTypes,
}: {
  request: ListedRequest;
  locale: Locale;
  showBranch?: boolean;
  repairTypes: RepairTypeOption[];
}) {
  const t = await getTranslations("appointments.requests");
  const tAppointments = await getTranslations("appointments");
  return (
    <li className="rounded-[14px] bg-muted">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 marker:hidden [&::-webkit-details-marker]:hidden">
          <PlateChip plate={r.car.plate} />
          <span className="order-3 flex min-w-0 basis-full flex-col gap-x-3 sm:order-none sm:flex-1 sm:basis-0 sm:flex-row sm:items-baseline">
            <span className="truncate font-medium">{r.problem}</span>
            <span className="text-sm text-muted-foreground sm:flex-none">
              {t("asked", { when: await shortWhen(r.day, r.half, locale) })}
              {showBranch && ` · ${r.branchName}`}
            </span>
          </span>
          <span className="ml-auto flex flex-none items-center gap-1 rounded-full bg-ok/10 px-2.5 py-0.5 text-sm font-medium whitespace-nowrap text-ok">
            <MessageCircle className="size-3.5" strokeWidth={2} aria-hidden />
            {tAppointments("viaLine")}
          </span>
          <span className={cn(ROW_BUTTON_CLASS, "order-4 w-full justify-center fill-primary group-open:hidden sm:order-none sm:w-auto")}>
            <Reply className="size-4" strokeWidth={1.75} aria-hidden />
            {t("answer")}
          </span>
        </summary>
        <div className="flex flex-col gap-4 px-3 pb-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="basis-full text-base text-foreground sm:hidden">{r.problem}</span>
            <Fact icon={MessageCircle} label={t("askedBy", { name: r.driverName })}>
              {r.driverName}
            </Fact>
            {r.sentAt && (
              <Fact
                icon={Clock}
                className="tabular-nums"
                label={t("sentAt", { date: formatDate(r.sentAt, locale, "short"), time: formatTime(r.sentAt) })}
              >
                {formatDate(r.sentAt, locale, "short")} {formatTime(r.sentAt)}
              </Fact>
            )}
          </div>
          <ActionForm action={confirmRequestAction} submitLabel={t("confirm")}>
            <p className="basis-full text-sm text-muted-foreground">{t("workHint")}</p>
            <input type="hidden" name="id" value={r.id} />
            <WorkFields repairTypes={repairTypes} />
          </ActionForm>
          <ActionForm action={offerDayAction} submitLabel={t("offer")} variant="outline">
            <p className="basis-full text-sm text-muted-foreground">{t("offerHint")}</p>
            <input type="hidden" name="id" value={r.id} />
            <WorkFields repairTypes={repairTypes} />
            <SlotFields min={todayInput()} />
          </ActionForm>
          <ActionForm action={closeRequestAction} submitLabel={t("close")} variant="destructive">
            <p className="basis-full text-sm text-muted-foreground">{t("closeHint")}</p>
            <input type="hidden" name="id" value={r.id} />
          </ActionForm>
        </div>
      </details>
    </li>
  );
}
