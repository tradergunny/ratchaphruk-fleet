import { Clock, MessageCircle, Reply } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { PlateChip } from "@/components/blocks/plate-chip";
import type { Locale } from "@/i18n/config";
import type { pendingRequests } from "@/lib/appointment-requests";
import { formatDate, formatTime, todayInput } from "@/lib/dates";
import { INPUT_CLASS } from "@/lib/ui";
import type { RepairTypeOption } from "@/lib/work";
import { closeRequestAction, confirmRequestAction, offerDayAction } from "./actions";
import { SlotFields, whenLabel } from "./appointment-row";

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
 * A driver's own request from LINE (issue 30): the car, the day and half
 * asked for, the problem and who asked. With the forms to confirm it, offer
 * another day, or close it.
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
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PlateChip plate={r.car.plate} />
        <span className="font-medium">{t("asked", { when: await whenLabel(r.day, r.half, locale) })}</span>
        {showBranch && <span className="text-sm text-muted-foreground">{r.branchName}</span>}
      </div>
      <p>{r.problem}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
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
        <details className="group ml-auto open:ml-0 open:basis-full open:rounded-[12px] open:bg-muted">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary marker:hidden hover:brightness-95 group-open:bg-transparent [&::-webkit-details-marker]:hidden">
            <Reply className="size-4" strokeWidth={1.75} aria-hidden />
            {t("answer")}
          </summary>
          <div className="flex flex-col gap-4 px-3 pb-3 text-base text-foreground">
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
      </div>
    </li>
  );
}
