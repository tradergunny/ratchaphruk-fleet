import { CalendarDays, Coins, Download, Package } from "lucide-react";
import Link from "next/link";
import Form from "next/form";
import { getLocale, getTranslations } from "next-intl/server";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { formatDate, formatDayShort, formatMonthYear, parseDateInput, todayInput } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { MAX_EXPORT_DAYS } from "@/lib/office";
import { reportBranches, revenueReport, type PayerRevenue, type ReportFigures } from "@/lib/reports";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";

// The revenue report (issue 34): what the Visits closed in a date range
// charged, split by Payer and side by side, and what their parts cost at
// Parts List prices. The Manager reads every Branch or one; a Clerk reads
// their own. The same Visits are added up by day, by month or by car, and
// can be downloaded as an Excel file (reports/export).
const VIEWS = ["day", "month", "car"] as const;
type View = (typeof VIEWS)[number];
/** The rows shown on the screen; the Excel file holds every row. */
const ROW_LIMIT = 200;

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
  // The days and Branch on the screen, carried to the other views and the file.
  const chosen = { from, to, ...(choosesBranch && branch ? { branch: branch.id } : {}) };
  const rows: Row[] = !report
    ? []
    : view === "day"
      ? report.days.map((row) => ({ key: row.day, label: formatDayShort(parseDateInput(row.day)!, locale), sub: day(row.day), figures: row }))
      : view === "month"
        ? report.months.map((row) => ({ key: row.month, label: formatMonthYear(parseDateInput(`${row.month}-01`)!, locale), figures: row }))
        : report.cars.map((row) => ({ key: row.carId, label: row.plate, figures: row }));
  const shown = rows.slice(0, ROW_LIMIT);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">
          {from === to ? day(from) : t("range", { from: day(from), to: day(to) })} ·{" "}
          {branch ? branch.name : t("allBranches")}
        </p>
      </div>

      <section className="rounded-card bg-card p-3 shadow-card">
        <Form action="/reports" className="flex flex-wrap items-end gap-2">
          {choosesBranch && (
            <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              {t("branch")}
              <select name="branch" defaultValue={branch?.id ?? "all"} className={`${INPUT_CLASS} h-12 text-base text-foreground`}>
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
          <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("from")}
            <input type="date" name="from" defaultValue={from} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
          </label>
          <label className="flex min-w-36 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            {t("to")}
            <input type="date" name="to" defaultValue={to} max={today} required className={`${INPUT_CLASS} h-12 text-base text-foreground`} />
          </label>
          {view !== "day" && <input type="hidden" name="view" value={view} />}
          <button type="submit" className="h-12 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105">
            {t("show")}
          </button>
        </Form>
      </section>

      {!report ? (
        <p role="alert" className="px-2 text-bad">
          {t("invalidRange", { days: MAX_EXPORT_DAYS })}
        </p>
      ) : (
        <>
          <section className="rounded-card bg-card px-5 py-4 shadow-card">
            <SectionTitle
              icon={Coins}
              title={t("revenueTitle")}
              hint={
                t("revenueHint", { count: report.total.visits }) +
                (report.total.withoutRepair > 0 ? ` ${t("withoutRepair", { count: report.total.withoutRepair })}` : "")
              }
            />
            <div className="grid gap-3 pt-3 sm:grid-cols-2">
              <PayerCard title={t("contractHolder")} revenue={report.total.contractHolder} work={t("work")} parts={t("parts")} />
              <PayerCard title={t("cooperative")} revenue={report.total.cooperative} work={t("work")} parts={t("parts")} />
            </div>
            <dl className="pt-3">
              <Line label={t("revenueTotal")} satang={report.total.revenueSatang} strong />
            </dl>
            <p className="pt-2 text-sm text-muted-foreground">{t("notPayments")}</p>
          </section>

          <section className="rounded-card bg-card px-5 py-4 shadow-card">
            <SectionTitle icon={Package} title={t("costTitle")} hint={t("costHint")} />
            <dl className="pt-3">
              <Line label={t("revenueTotal")} satang={report.total.revenueSatang} />
              <Line label={t("partsCost")} satang={report.total.partsCostSatang === 0 ? 0 : -report.total.partsCostSatang} />
              <Line label={t("left")} satang={report.total.leftSatang} strong />
            </dl>
            {report.total.unpricedParts > 0 && (
              <p className="pt-2 text-sm text-muted-foreground">{t("unpriced", { count: report.total.unpricedParts })}</p>
            )}
            <p className="pt-2 text-sm text-muted-foreground">{t("provisional")}</p>
          </section>

          <section className="rounded-card bg-card px-5 py-4 shadow-card">
            <SectionTitle icon={CalendarDays} title={t("breakdown")} />
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <nav aria-label={t("breakdown")} className="flex gap-1 rounded-full bg-muted p-1">
                {VIEWS.map((option) => (
                  <Link
                    key={option}
                    href={`/reports?${new URLSearchParams({ ...chosen, ...(option === "day" ? {} : { view: option }) })}`}
                    aria-current={option === view ? "page" : undefined}
                    className={`flex h-10 items-center rounded-full px-4 text-sm ${option === view ? "bg-card font-medium shadow-card" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {t(`views.${option}`)}
                  </Link>
                ))}
              </nav>
              {/* A file, not a page: a plain link, so it is never prefetched. */}
              <a
                href={`/reports/export?${new URLSearchParams(chosen)}`}
                className="ml-auto flex h-12 items-center gap-2 rounded-[12px] bg-muted px-4 font-medium hover:brightness-95"
              >
                <Download className="size-5" aria-hidden />
                {t("download")}
              </a>
            </div>
            {shown.length === 0 ? (
              <p className="py-3 text-muted-foreground">{t("noVisits")}</p>
            ) : (
              <>
              {/* A phone has no room for six columns: each row is its own block. */}
              <ul className="divide-y sm:hidden">
                {shown.map((row) => (
                  <li key={row.key} className="flex flex-col gap-1.5 py-3">
                    <p className="flex items-baseline gap-2 font-medium">
                      {row.label}
                      {row.sub && <span className="text-xs font-normal text-muted-foreground">{row.sub}</span>}
                      <span className="ml-auto text-sm font-normal text-muted-foreground tabular-nums">
                        {t("visits")} {row.figures.visits}
                      </span>
                    </p>
                    <dl className="text-sm">
                      <Line label={t("contractHolderShort")} satang={row.figures.contractHolder.totalSatang} />
                      <Line label={t("cooperativeShort")} satang={row.figures.cooperative.totalSatang} />
                      <Line label={t("partsCost")} satang={row.figures.partsCostSatang} />
                      <Line label={t("left")} satang={row.figures.leftSatang} strong />
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full min-w-[34rem] text-right tabular-nums">
                  <thead className="text-sm text-muted-foreground">
                    <tr className="border-b">
                      <th scope="col" className="py-2 pr-3 text-left font-normal">{t(`first.${view}`)}</th>
                      <th scope="col" className="px-3 py-2 font-normal">{t("visits")}</th>
                      <th scope="col" className="px-3 py-2 font-normal">{t("contractHolderShort")}</th>
                      <th scope="col" className="px-3 py-2 font-normal">{t("cooperativeShort")}</th>
                      <th scope="col" className="px-3 py-2 font-normal">{t("partsCost")}</th>
                      <th scope="col" className="py-2 pl-3 font-normal">{t("left")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((row) => (
                      <tr key={row.key}>
                        <th scope="row" className="py-3 pr-3 text-left font-medium whitespace-nowrap">
                          {row.label}
                          {row.sub && <span className="block text-xs font-normal text-muted-foreground">{row.sub}</span>}
                        </th>
                        <td className="px-3 py-3">{row.figures.visits}</td>
                        <td className="px-3 py-3">{formatBaht(row.figures.contractHolder.totalSatang)}</td>
                        <td className="px-3 py-3">{formatBaht(row.figures.cooperative.totalSatang)}</td>
                        <td className="px-3 py-3">{formatBaht(row.figures.partsCostSatang)}</td>
                        <td className="py-3 pl-3 font-medium">{formatBaht(row.figures.leftSatang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > shown.length && (
                <p className="pt-2 text-sm text-muted-foreground">{t("moreInFile", { shown: shown.length, count: rows.length })}</p>
              )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

type Row = { key: string; label: string; sub?: string; figures: ReportFigures };

function PayerCard({ title, revenue, work, parts }: { title: string; revenue: PayerRevenue; work: string; parts: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[14px] bg-muted px-4 py-3">
      <h3 className="text-sm text-muted-foreground">{title}</h3>
      <p className="text-2xl font-semibold tabular-nums">{formatBaht(revenue.totalSatang)}</p>
      <dl className="text-sm text-muted-foreground">
        <div className="flex justify-between gap-3">
          <dt>{work}</dt>
          <dd className="tabular-nums">{formatBaht(revenue.workSatang)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>{parts}</dt>
          <dd className="tabular-nums">{formatBaht(revenue.partsSatang)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Line({ label, satang, strong = false }: { label: string; satang: number; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2 ${strong ? "border-t font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatBaht(satang)}</dd>
    </div>
  );
}
