import {
  Building2,
  CarFront,
  CircleCheck,
  CircleDot,
  PenLine,
  Store,
  UserRoundX,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { FormAction } from "@/components/blocks/action-form";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { ABANDONED_FLAGS_PAUSED, abandonedCars, FLAG_LIST_LIMIT } from "@/lib/abandoned-cars";
import { daysIn } from "@/lib/car-status";
import { formatDate, type DateLocale } from "@/lib/dates";
import { carHref } from "@/lib/nav";
import { CONTRACT_MISMATCH_PAUSED, LIST_LIMIT, openMismatches } from "@/lib/office";
import { actorOf, requirePermission } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { clearFlagAction, settleMismatchAction } from "./actions";
import { DoneButton } from "./done-button";

// One row of the worklist: the plate, what is wrong, since when, the one thing to do.
const COLUMNS = "sm:grid-cols-[104px_minmax(0,1fr)_124px_132px]";


// The office's worklist (issues 27 and 33), as a triage inbox (DESIGN.md,
// the office worklist): the Contract Mismatches to settle and the cars a
// driver seems to have left, oldest first.
//
// Out of the menu since the founder's choices of 2026-12-09: both lists are
// paused, a changed price shows on its Visit's job sheet, and the office's
// file of closed Visits is downloaded from the reports page. While both
// lists are paused this address leads there. A list turned back on belongs
// at the top of the Manager's home, as what waits on the Manager.
export default async function OfficePage() {
  if (CONTRACT_MISMATCH_PAUSED && ABANDONED_FLAGS_PAUSED) redirect("/reports");
  const session = await requirePermission("office.lists");
  const actor = actorOf(session);
  const [t, rawLocale] = await Promise.all([getTranslations("office"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  // Paused (lib/office.ts): no list of Contract Mismatches.
  const mismatches = CONTRACT_MISMATCH_PAUSED ? [] : await openMismatches(actor);
  // Paused (lib/abandoned-cars.ts): no list of flagged cars.
  const abandoned = ABANDONED_FLAGS_PAUSED ? [] : await abandonedCars(actor);

  // A list cut at its limit holds more than it shows, so the count says "at least".
  const waiting = mismatches.length + abandoned.length;
  const cut = mismatches.length === LIST_LIMIT || abandoned.length === FLAG_LIST_LIMIT;

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <header className="px-1 pt-1 sm:px-2">
        <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">{t("title")}</h1>
        <p className={cn("mt-1 tabular-nums", waiting > 0 ? "font-medium text-warn" : "text-muted-foreground")}>
          {cut ? t("waitingAtLeast", { count: waiting }) : t("waiting", { count: waiting })}
        </p>
      </header>

      <div className="flex min-w-0 flex-col gap-4">
        {!CONTRACT_MISMATCH_PAUSED && (
          <Group
            icon={UserRoundX}
            title={t("mismatchTitle")}
            hint={t("mismatchHint")}
            count={mismatches.length}
            empty={t("noMismatches")}
            limit={LIST_LIMIT}
          >
            {mismatches.map((row) => (
              <Item
                key={row.id}
                carId={row.car.id}
                plate={row.car.plate}
                since={row.createdAt}
                locale={locale}
                action={settleMismatchAction.bind(null, row.id)}
                actionLabel={t("settle")}
                facts={
                  <>
                    <Link
                      href={`/visits/${row.visit.id}`}
                      className="-my-2.5 py-2.5 font-medium text-primary-lo tabular-nums hover:underline"
                    >
                      {formatVisitNumber(row.visit.number)}
                    </Link>
                    <Fact icon={Store} label={row.branch.name} />
                    {!row.visit.closedAt && <Fact icon={CircleDot} label={t("stillOpen")} />}
                  </>
                }
              >
                <Pair label={t("charged")} lead>
                  {row.chargedName}
                </Pair>
                <Pair label={t("holder")} missing={row.recordedName == null}>
                  {row.recordedName ?? t("notInRecords")}
                </Pair>
              </Item>
            ))}
          </Group>
        )}

        {!ABANDONED_FLAGS_PAUSED && (
          <Group
            icon={CarFront}
            title={t("abandonedTitle")}
            hint={t("abandonedHint")}
            count={abandoned.length}
            empty={t("noAbandoned")}
            limit={FLAG_LIST_LIMIT}
          >
            {abandoned.map((row) => (
              <Item
                key={row.id}
                carId={row.carId}
                plate={row.plate}
                since={row.flaggedAt}
                locale={locale}
                action={clearFlagAction.bind(null, row.id)}
                actionLabel={t("dealtWith")}
                facts={
                  <>
                    <Fact icon={Building2} label={row.cooperativeName} />
                    <Fact icon={PenLine} label={t("flaggedBy", { name: row.flaggedByName })} />
                  </>
                }
              >
                <Pair label={t("holder")} lead={row.contractHolderName != null} missing={row.contractHolderName == null}>
                  {row.contractHolderName ?? t("notInRecords")}
                </Pair>
                {row.note && <Pair label={t("note")}>{row.note}</Pair>}
              </Item>
            ))}
          </Group>
        )}
      </div>
    </div>
  );
}

/** One kind of thing that waits for the office: a white card, its heading and count, then plain rows. */
async function Group({
  icon,
  title,
  hint,
  count,
  empty,
  limit,
  children,
}: {
  icon: React.ComponentProps<typeof SectionTitle>["icon"];
  title: string;
  hint: string;
  count: number;
  empty: string;
  limit: number;
  children: React.ReactNode;
}) {
  const t = await getTranslations("office");
  return (
    <section className="rounded-card bg-card px-2 pt-5 pb-2 shadow-card">
      <SectionTitle icon={icon} title={title} count={count} hint={hint} className="px-3 sm:px-4" />
      {count === 0 ? (
        // Nothing waits: one quiet line, set under the title.
        <p className="flex items-center gap-2 px-3 pt-2 pb-3 text-muted-foreground sm:pr-4 sm:pl-16">
          <CircleCheck className="size-[18px] flex-none text-faint" strokeWidth={1.75} aria-hidden />
          {empty}
        </p>
      ) : (
        <>
          <div aria-hidden className={cn("mt-3 hidden gap-x-4 border-b px-4 pb-2 text-[13px] text-faint sm:grid", COLUMNS)}>
            <span>{t("colPlate")}</span>
            <span>{t("colWhat")}</span>
            <span>{t("colSince")}</span>
          </div>
          <ul className="divide-y max-sm:mt-2">{children}</ul>
          {count === limit && (
            <p className="border-t px-3 py-3 text-sm text-muted-foreground sm:px-4">{t("limited", { count: limit })}</p>
          )}
        </>
      )}
    </section>
  );
}

/** One thing that waits: which car, what is wrong, since when, and the one thing to do about it. */
async function Item({
  carId,
  plate,
  since,
  locale,
  action,
  actionLabel,
  facts,
  children,
}: {
  carId: string;
  plate: string;
  since: Date;
  locale: DateLocale;
  action: FormAction;
  actionLabel: string;
  /** The quiet line under the names: icon facts and the way to the Visit. */
  facts: React.ReactNode;
  /** The names that matter, as label and value. */
  children: React.ReactNode;
}) {
  const t = await getTranslations("office");
  return (
    <li className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2.5 px-3 py-4 sm:px-4", COLUMNS)}>
      <Link
        href={carHref(carId, "office")}
        aria-label={t("openCar", { plate })}
        className="-my-2 flex w-fit py-2 max-sm:row-start-1 sm:pt-[9px]"
      >
        <PlateChip plate={plate} />
      </Link>
      <div className="min-w-0 max-sm:col-span-2 max-sm:row-start-2">
        <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-0.5">{children}</dl>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">{facts}</p>
      </div>
      <p className="tabular-nums max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right">
        <span className="text-[15px] leading-6 sm:block">{formatDate(since, locale, "short")}</span>
        <span className="text-[13px] text-muted-foreground max-sm:ml-2 sm:block">{t("waited", { days: daysIn(since) })}</span>
      </p>
      <div className="max-sm:col-span-2 sm:justify-self-end">
        <DoneButton action={action} label={actionLabel} plate={plate} />
      </div>
    </li>
  );
}

/** A name with what it is, so two names in one row cannot be mixed up. */
function Pair({
  label,
  lead,
  missing,
  children,
}: {
  label: string;
  /** The name the row is about. */
  lead?: boolean;
  /** Nothing in our records: said quietly. */
  missing?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt className="text-sm leading-6 text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 leading-6 break-words", lead && "font-medium", missing && "text-muted-foreground")}>{children}</dd>
    </>
  );
}
