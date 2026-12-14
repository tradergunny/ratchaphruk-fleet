import {
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Info,
  Package,
  ReceiptText,
  Store,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import Form from "next/form";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import {
  formatDate,
  formatDayMonth,
  formatDayShort,
  formatMonthYear,
  parseDateInput,
  todayInput,
  type DateLocale,
} from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { MAX_EXPORT_DAYS } from "@/lib/office";
import { can } from "@/lib/permissions";
import { reportBranches, revenueReport, type PayerRevenue, type ReportFigures } from "@/lib/reports";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { dayBars, monthBars, peak, PERIODS, periodOf, periodRange, split, type Bar } from "./figures";

// The revenue report (issue 34): what the Visits closed in a date range
// charged, split by Payer and side by side, and what their parts cost at
// Parts List prices. The Manager reads every Branch or one; a Clerk reads
// their own. The same Visits are added up by day, by month or by car, and
// can be downloaded as an Excel file (reports/export). The Manager also
// downloads the office's file here, one row per Visit for the same days and
// Branch (reports/office-file), since งานสำนักงาน left the menu (2026-12-09).
//
// Laid out as a reporting screen (DESIGN.md, the reports page): the period
// and the Branch, the figures the report exists for in one band, then two
// sides, the Visits added up at the left and how to read them in the rail.
const VIEWS = ["day", "month", "car"] as const;
type View = (typeof VIEWS)[number];
/** The rows shown on the screen; the Excel file holds every row. */
const ROW_LIMIT = 200;

const FIELD = cn(INPUT_CLASS, "h-11 text-foreground lg:w-auto");

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { session } = await tenantContext("reports.view");
  const actor = actorOf(session);
  const params = await searchParams;
  const [t, rawLocale] = await Promise.all([getTranslations("reports"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const branches = await reportBranches(actor);
  const choosesBranch = actor.branchId == null;
  const branch = choosesBranch ? branches.find((b) => b.id === params.branch) : branches[0];

  const today = todayInput();
  const asked = (value: unknown, fallback: string) =>
    typeof value === "string" && parseDateInput(value) ? value : fallback;
  // This month so far, unless other days were chosen.
  const from = asked(params.from, `${today.slice(0, 8)}01`);
  const to = asked(params.to, today);
  const report = await revenueReport(actor, from, to, branch?.id);
  const day = (value: string) => formatDate(parseDateInput(value)!, locale, "short");
  const view: View = VIEWS.find((v) => v === params.view) ?? "day";
  // The Branch and the view on the screen, carried to another period; with
  // the days, carried to the other views and the file.
  const kept: Record<string, string> = choosesBranch && branch ? { branch: branch.id } : {};
  const chosen: Record<string, string> = { from, to, ...kept };
  const address = (query: Record<string, string>) => `/reports?${new URLSearchParams(query)}`;
  const period = periodOf(from, to, today);

  const rows: Row[] = !report
    ? []
    : view === "day"
      ? report.days.map((row) => ({ key: row.day, label: formatDayShort(parseDateInput(row.day)!, locale), sub: day(row.day), figures: row }))
      : view === "month"
        ? report.months.map((row) => ({ key: row.month, label: formatMonthYear(parseDateInput(`${row.month}-01`)!, locale), figures: row }))
        : report.cars.map((row) => ({ key: row.carId, label: row.plate, plate: row.plate, figures: row }));
  const shown = rows.slice(0, ROW_LIMIT);
  const empty = report != null && report.total.visits === 0;
  // A chart only where it says more than the numbers under it.
  const bars = !report
    ? null
    : view === "day"
      ? dayBars(report.days, from, to, today)
      : view === "month"
        ? monthBars(report.months, from, to, today)
        : null;

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3 px-1 sm:px-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">{t("title")}</h1>
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1.5 text-sm text-muted-foreground">
            <Fact icon={CalendarRange} label={from === to ? day(from) : t("range", { from: day(from), to: day(to) })} />
            <Fact icon={Store} label={branch ? branch.name : t("allBranches")} />
          </p>
        </div>
        {report && !empty && (
          // A file, not a page: a plain link, so it is never prefetched.
          <a
            href={`/reports/export?${new URLSearchParams(chosen)}`}
            className="flex h-11 flex-none items-center gap-2 rounded-[12px] bg-card px-3.5 font-medium outline-none hover:bg-card/70 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Download className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {t("download")}
          </a>
        )}
      </header>

      {/* The period and the Branch: the usual periods are one tap, any other days are typed. */}
      <section className="flex flex-col gap-3 rounded-card bg-card p-3 shadow-card xl:flex-row xl:items-center xl:gap-5">
        <nav aria-label={t("period")} className="flex flex-wrap gap-1.5">
          {PERIODS.map((option) => (
            <Link
              key={option}
              href={address({ ...periodRange(option, today), ...kept, ...(view === "day" ? {} : { view }) })}
              aria-current={option === period ? "true" : undefined}
              className={cn(
                "flex h-11 items-center rounded-full px-4 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                option === period
                  ? "bg-foreground font-medium text-background"
                  : "bg-muted text-muted-foreground hover:bg-[#ececee] hover:text-foreground",
              )}
            >
              {t(`periods.${option}`)}
            </Link>
          ))}
        </nav>
        <Form
          action="/reports"
          className="grid grid-cols-2 gap-2.5 text-sm text-muted-foreground sm:flex sm:flex-wrap sm:items-end lg:items-center xl:ml-auto xl:flex-nowrap"
        >
          <label className="flex min-w-0 flex-col gap-1 sm:flex-1 lg:flex-none lg:flex-row lg:items-center lg:gap-2.5">
            {t("from")}
            <input type="date" name="from" defaultValue={from} max={today} required className={FIELD} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 sm:flex-1 lg:flex-none lg:flex-row lg:items-center lg:gap-2.5">
            {t("to")}
            <input type="date" name="to" defaultValue={to} max={today} required className={FIELD} />
          </label>
          {choosesBranch && (
            <label className="col-span-2 flex min-w-0 flex-col gap-1 sm:flex-1 lg:flex-none lg:flex-row lg:items-center lg:gap-2.5 lg:border-l lg:pl-5">
              {t("branch")}
              <select name="branch" defaultValue={branch?.id ?? "all"} className={cn(FIELD, "lg:min-w-40")}>
                <option value="all">{t("allBranches")}</option>
                {branches.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {option.active ? "" : ` (${t("closed")})`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {view !== "day" && <input type="hidden" name="view" value={view} />}
          <button
            type="submit"
            className="col-span-2 h-11 rounded-[12px] fill-primary px-6 text-[15px] font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t("show")}
          </button>
        </Form>
      </section>

      {!report ? (
        <p role="alert" className="flex items-center gap-2.5 rounded-[14px] bg-bad/10 px-4 py-3 font-medium text-bad">
          <TriangleAlert className="size-[18px] flex-none" strokeWidth={1.75} aria-hidden />
          {t("invalidRange", { days: MAX_EXPORT_DAYS })}
        </p>
      ) : empty ? (
        // Said once, in a card no taller than it needs: no row of zeros and no empty chart.
        <section className="flex flex-col items-center rounded-card bg-card px-6 py-14 text-center shadow-card">
          <span aria-hidden className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">
            <ChartColumn className="size-7" strokeWidth={1.5} />
          </span>
          <h2 className="mt-4 text-lg font-semibold">{t("noVisits")}</h2>
          <p className="mt-1 text-muted-foreground">{t(choosesBranch && branch ? "emptyHintBranch" : "emptyHint")}</p>
        </section>
      ) : (
        <>
          <Headline total={report.total} t={t} />

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section className="flex min-w-0 flex-col gap-5 rounded-card bg-card px-5 py-6 shadow-card sm:px-7">
              <div className="flex flex-wrap items-center gap-3">
                <SectionTitle icon={CalendarDays} title={t("breakdown")} className="min-w-56 flex-1" />
                <nav aria-label={t("breakdown")} className="flex gap-0.5 rounded-full bg-muted p-1 max-sm:w-full">
                  {VIEWS.map((option) => (
                    <Link
                      key={option}
                      href={address({ ...chosen, ...(option === "day" ? {} : { view: option }) })}
                      aria-current={option === view ? "page" : undefined}
                      className={cn(
                        "flex h-10 flex-1 items-center justify-center rounded-full px-5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        option === view ? "bg-primary-soft text-primary-lo" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t(`views.${option}`)}
                    </Link>
                  ))}
                </nav>
              </div>

              {bars && view !== "car" && (
                <Bars
                  bars={bars}
                  caption={t(`chart.${view}`)}
                  peakLine={t.rich("peak", {
                    amount: formatBaht(peak(bars).satang),
                    when: barName(peak(bars).key, locale, "long"),
                    b: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
                  })}
                  locale={locale}
                />
              )}

              {/* A phone has no room for seven columns: each row is its own block. */}
              <ul className="divide-y border-t sm:hidden">
                {shown.map((row) => (
                  <li key={row.key} className="flex flex-col gap-1.5 py-3.5 last:pb-0">
                    <p className="flex items-center gap-2 font-medium">
                      <RowName row={row} label={t("openCar", { plate: row.label })} />
                      <span className="text-[13px] font-normal text-muted-foreground">
                        {row.sub ? `${row.sub} · ` : ""}
                        {t("visitsCount", { count: row.figures.visits })}
                      </span>
                      <span className="ml-auto font-semibold tabular-nums">{formatBaht(row.figures.revenueSatang)}</span>
                    </p>
                    <dl className="text-sm text-muted-foreground">
                      <Line label={t("contractHolderShort")} satang={row.figures.contractHolder.totalSatang} />
                      <Line label={t("cooperativeShort")} satang={row.figures.cooperative.totalSatang} />
                      <Line label={t("partsCost")} satang={row.figures.partsCostSatang} />
                      <Line label={t("left")} satang={row.figures.leftSatang} />
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[44rem] text-right tabular-nums">
                  <thead className="text-[13px] text-faint">
                    <tr className="border-b">
                      <th scope="col" className="pb-2 text-left font-normal">{t(`first.${view}`)}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("visits")}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("contractHolderShort")}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("cooperativeShort")}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("charged")}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("partsCost")}</th>
                      <th scope="col" className="pb-2 pl-6 font-normal">{t("left")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((row) => (
                      <tr key={row.key}>
                        <th scope="row" className="py-3 text-left font-medium whitespace-nowrap">
                          <RowName row={row} label={t("openCar", { plate: row.label })} />
                          {row.sub && <span className="pl-2.5 text-[13px] font-normal text-muted-foreground">{row.sub}</span>}
                        </th>
                        <td className="py-3 pl-6">{row.figures.visits}</td>
                        <Amount satang={row.figures.contractHolder.totalSatang} />
                        <Amount satang={row.figures.cooperative.totalSatang} />
                        <Amount satang={row.figures.revenueSatang} />
                        <Amount satang={row.figures.partsCostSatang} />
                        <Amount satang={row.figures.leftSatang} strong />
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="font-semibold">
                    <tr className="border-t border-foreground">
                      <th scope="row" className="pt-3 text-left font-semibold">{t("wholePeriod")}</th>
                      <td className="pt-3 pl-6">{report.total.visits}</td>
                      <td className="pt-3 pl-6">{formatBaht(report.total.contractHolder.totalSatang)}</td>
                      <td className="pt-3 pl-6">{formatBaht(report.total.cooperative.totalSatang)}</td>
                      <td className="pt-3 pl-6">{formatBaht(report.total.revenueSatang)}</td>
                      <td className="pt-3 pl-6">{formatBaht(report.total.partsCostSatang)}</td>
                      <td className="pt-3 pl-6">{formatBaht(report.total.leftSatang)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {rows.length > shown.length && (
                <p className="text-sm text-muted-foreground">{t("moreInFile", { shown: shown.length, count: rows.length })}</p>
              )}
            </section>

            {/* How to read the figures: flat on a darker grey, no lift. */}
            <aside aria-label={t("readingTitle")} className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
              {can(session.role, "office.export") && (
                <RailSection icon={FileSpreadsheet} title={t("officeFileTitle")} hint={t("officeFileHint")}>
                  {/* A file, not a page; white and small: a button in the rail is never the filled blue. */}
                  <a
                    href={`/reports/office-file?${new URLSearchParams(chosen)}`}
                    className="flex h-11 w-fit items-center gap-1.5 rounded-[12px] bg-card px-3.5 text-[15px] font-medium outline-none hover:bg-card/70 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Download className="size-4" strokeWidth={1.75} aria-hidden />
                    {t("officeFileDownload")}
                  </a>
                  <p className="text-[13px] text-muted-foreground">{t("officeFileProvisional")}</p>
                </RailSection>
              )}
              <RailSection icon={Package} title={t("costTitle")}>
                <dl className="divide-y rounded-[14px] bg-card px-3.5 py-1">
                  <Line label={t("revenueTotal")} satang={report.total.revenueSatang} roomy />
                  <Line label={t("partsCost")} satang={report.total.partsCostSatang === 0 ? 0 : -report.total.partsCostSatang} roomy />
                  <Line label={t("left")} satang={report.total.leftSatang} roomy strong />
                </dl>
                <p className="text-sm text-muted-foreground">{t("costHint")}</p>
              </RailSection>
              <RailSection icon={Info} title={t("readingTitle")}>
                <ul className="flex flex-col gap-2.5 text-sm text-muted-foreground">
                  <li><Fact icon={ReceiptText} label={t("notPayments")} className="items-start [&>svg]:mt-[3px]" /></li>
                  <li><Fact icon={CalendarCheck} label={t("byCloseDay")} className="items-start [&>svg]:mt-[3px]" /></li>
                  {report.total.unpricedParts > 0 && (
                    <li className="text-warn">
                      <Fact icon={TriangleAlert} label={t("unpriced", { count: report.total.unpricedParts })} className="items-start [&>svg]:mt-[3px]" />
                    </li>
                  )}
                  <li><Fact icon={FlaskConical} label={t("provisional")} className="items-start [&>svg]:mt-[3px]" /></li>
                </ul>
              </RailSection>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

type Words = Awaited<ReturnType<typeof getTranslations<"reports">>>;
type Row = { key: string; label: string; sub?: string; plate?: string; figures: ReportFigures };

/**
 * The figures the report exists for, in one white band parted by hairlines:
 * everything charged, each Payer's side of it, and how many Visits closed.
 * The thin bar splits the total once; the squares beside the two Payers name
 * its two colours, so it needs no legend.
 */
function Headline({ total, t }: { total: ReportFigures; t: Words }) {
  const shares = split(total.contractHolder.totalSatang, total.cooperative.totalSatang);
  return (
    <section
      aria-label={t("revenueTitle")}
      className="grid rounded-card bg-card py-1 shadow-card sm:grid-cols-2 sm:py-0 lg:grid-cols-[1.35fr_1fr_1fr_0.8fr] lg:py-6"
    >
      <div className="flex flex-col px-5 py-4 sm:px-7 sm:py-6 lg:py-0">
        <h2 className="text-sm text-muted-foreground">{t("revenueTitle")}</h2>
        <p className="text-[32px] leading-[1.2] font-semibold tracking-[-0.022em] tabular-nums">{formatBaht(total.revenueSatang)}</p>
        {shares && (
          <>
            <div aria-hidden className="mt-3 flex h-2 gap-[3px]">
              {shares[0] > 0 && <span className="rounded-full bg-foreground" style={{ flexGrow: total.contractHolder.totalSatang }} />}
              {shares[1] > 0 && <span className="rounded-full bg-[#c6c7cc]" style={{ flexGrow: total.cooperative.totalSatang }} />}
            </div>
            <p className="mt-1.5 flex justify-between gap-3 text-[13px] text-muted-foreground tabular-nums">
              <span>{t("share", { name: t("contractHolderShort"), percent: shares[0] })}</span>
              <span>{t("share", { name: t("cooperativeShort"), percent: shares[1] })}</span>
            </p>
          </>
        )}
      </div>
      <PayerFigure className="border-t sm:border-t-0 sm:border-l" swatch="bg-foreground" title={t("contractHolder")} revenue={total.contractHolder} t={t} />
      <PayerFigure className="border-t lg:border-t-0 lg:border-l" swatch="bg-[#c6c7cc]" title={t("cooperative")} revenue={total.cooperative} t={t} />
      <div className="flex flex-col border-t px-5 py-4 sm:border-l sm:px-7 sm:py-6 lg:border-t-0 lg:py-0">
        <h2 className="text-sm text-muted-foreground">{t("visits")}</h2>
        <p className="text-2xl leading-tight font-semibold tracking-[-0.02em] tabular-nums">{total.visits}</p>
        {total.withoutRepair > 0 && (
          <p className="mt-2.5 text-sm text-muted-foreground">{t("withoutRepair", { count: total.withoutRepair })}</p>
        )}
      </div>
    </section>
  );
}

function PayerFigure({
  title,
  revenue,
  swatch,
  className,
  t,
}: {
  title: string;
  revenue: PayerRevenue;
  swatch: string;
  className: string;
  t: Words;
}) {
  return (
    <div className={cn("flex flex-col px-5 py-4 sm:px-7 sm:py-6 lg:py-0", className)}>
      <h2 className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className={cn("size-2.5 flex-none rounded-[3px]", swatch)} />
        {title}
      </h2>
      <p className="text-2xl leading-tight font-semibold tracking-[-0.02em] tabular-nums">{formatBaht(revenue.totalSatang)}</p>
      <dl className="mt-2.5 text-sm text-muted-foreground lg:max-w-60">
        <Line label={t("work")} satang={revenue.workSatang} />
        <Line label={t("parts")} satang={revenue.partsSatang} />
      </dl>
    </div>
  );
}

/** A day or a month as a bar is named: "4 ธ.ค." or "ธันวาคม 2569" in a sentence, shorter under a bar. */
function barName(key: string, locale: DateLocale, style: "long" | "weekday" | "short") {
  if (key.length === 7) {
    const first = parseDateInput(`${key}-01`)!;
    // Under a bar only the month's short name fits: "1 ธ.ค." without its day.
    return style === "long" ? formatMonthYear(first, locale) : formatDayMonth(first, locale).replace(/^\d+\s*/, "");
  }
  const date = parseDateInput(key)!;
  if (style === "long") return formatDayMonth(date, locale);
  return style === "weekday" ? formatDayShort(date, locale) : String(date.getUTCDate());
}

/**
 * The small chart (DESIGN.md, Small charts): one bar per day or month, no
 * axis, no gridlines and no legend. The highest is said in words above, and
 * today's bar is the blue one. The table under it holds every number, so the
 * chart is one image to a screen reader.
 */
function Bars({ bars, caption, peakLine, locale }: { bars: Bar[]; caption: string; peakLine: React.ReactNode; locale: DateLocale }) {
  const months = bars[0].key.length === 7;
  // Up to two weeks each bar carries its figure and its day; up to a month,
  // its day number; beyond that only the two ends are named.
  const few = bars.length <= 14;
  const many = bars.length > 31;
  const gap = many ? "gap-[3px]" : few ? "gap-1.5 sm:gap-2" : "gap-1";
  const cell = "min-w-0 flex-1 max-w-16";
  return (
    <figure className="flex flex-col gap-2.5">
      <figcaption className="flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground">
        <span>{caption}</span>
        <span>{peakLine}</span>
      </figcaption>
      <div role="img" aria-label={caption} className={cn("flex h-24 items-stretch sm:h-32", gap)}>
        {bars.map((bar) => (
          <div
            key={bar.key}
            title={`${barName(bar.key, locale, "long")} · ${formatBaht(bar.satang)}`}
            className={cn(cell, "flex flex-col justify-end gap-1")}
          >
            {few && bar.satang > 0 && (
              <span className="hidden truncate text-center text-xs text-muted-foreground tabular-nums sm:block">
                {formatBaht(bar.satang)}
              </span>
            )}
            {/* The figure sits on its bar: the bar's height leaves it room. */}
            <span
              className={cn(
                "min-h-[3px] w-full flex-none rounded-t-[9px] rounded-b-[3px]",
                bar.satang === 0 ? "bg-[#ececee]" : bar.now ? "bg-primary" : "bg-[#c6c7cc]",
                !few && "rounded-t-[4px] rounded-b-[2px]",
              )}
              style={{ height: `calc((100% - 22px) * ${bar.share.toFixed(4)})` }}
            />
          </div>
        ))}
      </div>
      {!many && (
        <div aria-hidden className={cn("text-xs text-muted-foreground tabular-nums sm:text-[13px]", gap, few ? "flex" : "hidden sm:flex")}>
          {bars.map((bar) => (
            <span key={bar.key} className={cn(cell, "truncate text-center", bar.now && "font-semibold text-foreground")}>
              {few && !months ? (
                <>
                  <span className="sm:hidden">{barName(bar.key, locale, "short")}</span>
                  <span className="max-sm:hidden">{barName(bar.key, locale, "weekday")}</span>
                </>
              ) : (
                barName(bar.key, locale, "short")
              )}
            </span>
          ))}
        </div>
      )}
      {!few && (
        <div aria-hidden className={cn("flex justify-between text-xs text-muted-foreground tabular-nums", !many && "sm:hidden")}>
          <span>{barName(bars[0].key, locale, "long")}</span>
          <span>{barName(bars[bars.length - 1].key, locale, "long")}</span>
        </div>
      )}
    </figure>
  );
}

/** A row's name: the day or the month in words, a car by its plate, which opens its history. */
function RowName({ row, label }: { row: Row; label: string }) {
  if (!row.plate) return <>{row.label}</>;
  return (
    <Link
      href={`/cars/${row.key}`}
      aria-label={label}
      className="inline-flex rounded-[5px] align-middle outline-none hover:brightness-95 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <PlateChip plate={row.plate} />
    </Link>
  );
}

/** An amount in a table: right-aligned, and faint when it is nothing, so the rows that charged stand out. */
function Amount({ satang, strong = false }: { satang: number; strong?: boolean }) {
  return (
    <td className={cn("py-3 pl-6", satang === 0 ? "text-faint" : strong && "font-medium")}>{formatBaht(satang)}</td>
  );
}

function Line({ label, satang, strong = false, roomy = false }: { label: string; satang: number; strong?: boolean; roomy?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", roomy ? "py-2.5 text-foreground" : "py-0.5", strong && "font-semibold")}>
      <dt>{label}</dt>
      <dd className={cn("tabular-nums", !roomy && "text-foreground")}>{formatBaht(satang)}</dd>
    </div>
  );
}
