import { ArrowRight, CarFront, Clock, Download, FileSpreadsheet, PenLine, Tag, UserRoundX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm } from "@/components/blocks/action-form";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { abandonedCars, FLAG_LIST_LIMIT } from "@/lib/abandoned-cars";
import { formatDate, formatTime, parseDateInput, todayInput } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { changedPrices, exportRange, LIST_LIMIT, MAX_EXPORT_DAYS, openMismatches } from "@/lib/office";
import { carHref } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { actorOf, requirePermission } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { formatVisitNumber } from "@/lib/visit-number";
import { clearFlagAction, settleMismatchAction } from "./actions";

// The Manager's lists and the office file (issue 27): Contract Mismatches to
// settle, prices the counter changed, and the closed Visits of a date range
// for the office's instalment program.
export default async function OfficePage({ searchParams }: PageProps<"/office">) {
  const session = await requirePermission("office.lists");
  const actor = actorOf(session);
  const params = await searchParams;
  const [t, rawLocale] = await Promise.all([getTranslations("office"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const mismatches = await openMismatches(actor);
  const prices = await changedPrices(actor);
  const abandoned = await abandonedCars(actor);

  const today = todayInput();
  const monthStart = `${today.slice(0, 8)}01`;
  const asked = (value: unknown, fallback: string) =>
    typeof value === "string" && parseDateInput(value) ? value : fallback;
  const from = asked(params.from, monthStart);
  const to = asked(params.to, today);
  const invalid = params.invalid === "1" || !exportRange(from, to);
  const when = (date: Date) => `${formatDate(date, locale, "short")} · ${formatTime(date)}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      {can(session.role, "office.export") && (
        <Section icon={FileSpreadsheet} title={t("fileTitle")} hint={t("fileHint")}>
          <form action="/office/export" method="get" className="flex flex-wrap items-end gap-2 pt-3">
            <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              {t("from")}
              <input type="date" name="from" defaultValue={from} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
            </label>
            <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              {t("to")}
              <input type="date" name="to" defaultValue={to} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
            </label>
            <button
              type="submit"
              className="flex h-12 items-center gap-2 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105"
            >
              <Download className="size-5" aria-hidden />
              {t("download")}
            </button>
          </form>
          {invalid && (
            <p role="alert" className="pt-2 text-sm text-bad">
              {t("invalidRange", { days: MAX_EXPORT_DAYS })}
            </p>
          )}
          <p className="pt-3 text-sm text-muted-foreground">{t("provisional")}</p>
        </Section>
      )}

      <Section icon={UserRoundX} title={t("mismatchTitle", { count: mismatches.length })} hint={t("mismatchHint")}>
        {mismatches.length === 0 ? (
          <Empty>{t("noMismatches")}</Empty>
        ) : (
          <ul className="divide-y">
            {mismatches.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={carHref(row.car.id, "office")} aria-label={t("openCar", { plate: row.car.plate })} className="flex min-h-10 items-center">
                    <PlateChip plate={row.car.plate} />
                  </Link>
                  <Link href={`/visits/${row.visit.id}`} className="-my-2.5 py-2.5 text-sm font-medium text-primary tabular-nums hover:underline">
                    {formatVisitNumber(row.visit.number)}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {row.branch.name} · {formatDate(row.createdAt, locale, "short")}
                    {row.visit.closedAt ? "" : ` · ${t("stillOpen")}`}
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-muted-foreground">{row.recordedName ?? t("noHolder")}</span>
                  <ArrowRight className="size-4 text-muted-foreground" aria-label={t("chargedInstead")} />
                  <span className="font-medium">{row.chargedName}</span>
                </p>
                <ActionForm
                  action={settleMismatchAction.bind(null, row.id)}
                  submitLabel={t("settle")}
                  variant="outline"
                />
              </li>
            ))}
          </ul>
        )}
        {mismatches.length === LIST_LIMIT && <p className="pt-2 text-sm text-muted-foreground">{t("limited", { count: LIST_LIMIT })}</p>}
      </Section>

      <Section icon={CarFront} title={t("abandonedTitle", { count: abandoned.length })} hint={t("abandonedHint")}>
        {abandoned.length === 0 ? (
          <Empty>{t("noAbandoned")}</Empty>
        ) : (
          <ul className="divide-y">
            {abandoned.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={carHref(row.carId, "office")} aria-label={t("openCar", { plate: row.plate })} className="flex min-h-10 items-center">
                    <PlateChip plate={row.plate} />
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {row.cooperativeName} · {formatDate(row.flaggedAt, locale, "short")} · {t("flaggedBy", { name: row.flaggedByName })}
                  </span>
                </div>
                <p className="text-sm">
                  {row.contractHolderName ? t("holderInRecords", { name: row.contractHolderName }) : t("noHolder")}
                </p>
                {row.note && <p>{row.note}</p>}
                <ActionForm action={clearFlagAction.bind(null, row.id)} submitLabel={t("dealtWith")} variant="outline" />
              </li>
            ))}
          </ul>
        )}
        {abandoned.length === FLAG_LIST_LIMIT && (
          <p className="pt-2 text-sm text-muted-foreground">{t("limited", { count: FLAG_LIST_LIMIT })}</p>
        )}
      </Section>

      <Section icon={Tag} title={t("pricesTitle")} hint={t("pricesHint")}>
        {prices.length === 0 ? (
          <Empty>{t("noPrices")}</Empty>
        ) : (
          <ul className="divide-y">
            {prices.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3">
                <div className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 font-medium">{row.title}</span>
                  <span className="whitespace-nowrap tabular-nums">
                    <span className="text-muted-foreground line-through">
                      {row.fromSatang == null ? t("noPrice") : formatBaht(row.fromSatang)}
                    </span>{" "}
                    → <span className="font-semibold">{row.toSatang == null ? t("noPrice") : formatBaht(row.toSatang)}</span>
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <PlateChip plate={row.plate} />
                  <Link href={`/visits/${row.visitId}`} className="font-medium text-primary tabular-nums hover:underline">
                    {formatVisitNumber(row.visitNumber)}
                  </Link>
                  <span>{row.branchName}</span>
                  <Fact icon={PenLine} label={t("changedBy", { name: row.byName })}>
                    {row.byName}
                  </Fact>
                  <Fact icon={Clock} label={when(row.at)} className="tabular-nums" />
                </p>
              </li>
            ))}
          </ul>
        )}
        {prices.length === LIST_LIMIT && <p className="pt-2 text-sm text-muted-foreground">{t("limited", { count: LIST_LIMIT })}</p>}
      </Section>
    </div>
  );
}

function Section({ icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card bg-card px-5 py-4 shadow-card">
      <SectionTitle icon={icon} title={title} hint={hint} />
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-muted-foreground">{children}</p>;
}
