import {
  ArrowRight,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Coins,
  Download,
  FileSpreadsheet,
  Hourglass,
  LogIn,
  Package,
  Store,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { addDaysInput, formatDate, formatTime, formatWeekday, parseDateInput, toDateInput, todayInput } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { exportRange, MAX_EXPORT_DAYS } from "@/lib/office";
import { dailyOverview, overviewBranches, type DailyOverview, type PartGroup } from "@/lib/overview";
import type { RequisitionView } from "@/lib/requisitions";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { DayPicker } from "./day-picker";

// A step to another day: a white pill on the ground.
const DAY_STEP = "flex h-11 flex-none items-center gap-1 rounded-full bg-card px-3 text-[15px] font-medium sm:px-4";
// A row that leads on: the whole line is the link.
const ROW = "relative grid items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-4";
const COLUMN_HEAD = "hidden gap-4 border-b px-4 pb-2 text-[13px] text-faint sm:grid";
const WAIT_COLUMNS = "sm:grid-cols-[112px_minmax(0,1fr)_84px_108px_104px_16px]";
const BRANCH_COLUMNS = "sm:grid-cols-[minmax(0,1fr)_88px_88px_96px_136px_16px]";
const PART_COLUMNS = "sm:grid-cols-[minmax(0,1.5fr)_112px_minmax(0,1fr)_minmax(0,0.9fr)_96px]";
const RAIL_FIELD = `${INPUT_CLASS} h-11 border-transparent text-[15px] text-foreground`;

type T = Awaited<ReturnType<typeof getTranslations<"overview">>>;

// The Manager's Daily Overview (issue 20), the screen opened first each
// morning. What still waits comes first, across every Branch; then each
// Branch as one line of the day's four figures; then the chosen Branch's
// day. Two sides (DESIGN.md, the Two Sides Rule): rows to open at the left,
// the cost of parts and the Excel file in the grey rail at the right.
// Nothing is computed here that lib/overview.ts does not already give:
// the Branches' figures are that one Overview, read once per Branch.
export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const { session } = await tenantContext("overview.view");
  const params = await searchParams;
  const actor = actorOf(session);
  const [t, rawLocale] = await Promise.all([getTranslations("overview"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const branches = await overviewBranches(actor);
  const today = todayInput();
  const asked = typeof params.date === "string" && parseDateInput(params.date) ? params.date : today;
  const day = asked > today ? today : asked;
  const branch = branches.find((b) => b.id === params.branch) ?? branches.find((b) => b.active) ?? branches[0];
  if (!branch) {
    return <p className="px-2 text-muted-foreground">{t("noBranches")}</p>;
  }

  // One Branch after another: the local dev database mixes up simultaneous queries.
  const all: { branch: (typeof branches)[number]; overview: DailyOverview }[] = [];
  for (const each of branches) {
    all.push({ branch: each, overview: (await dailyOverview(actor, each.id, day))! });
  }
  const quiet = (o: DailyOverview) => o.carsIn.length + o.carsDone.length + o.parts.length + o.waiting.length === 0;
  // A closed Branch is listed only while it still has something to show.
  const listed = all.filter((row) => row.branch.active || row.branch.id === branch.id || !quiet(row.overview));
  const overview = all.find((row) => row.branch.id === branch.id)!.overview;
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const waiting = listed
    .flatMap((row) => row.overview.waiting)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const sum = (pick: (o: DailyOverview) => number) => listed.reduce((total, row) => total + pick(row.overview), 0);
  const unpriced = sum((o) => o.unpriced);
  const unpricedAt = listed.find((row) => row.overview.unpriced > 0)?.branch.id;

  const dayDate = parseDateInput(day)!;
  const dayLine = `${formatWeekday(dayDate, locale)} · ${formatDate(dayDate, locale)}`;
  const link = (branchId: string, date: string, anchor = "") =>
    `/overview?${new URLSearchParams(date === today ? { branch: branchId } : { branch: branchId, date })}${anchor}`;
  // A requisition asked for on another day says which.
  const askedAt = (at: Date) =>
    toDateInput(at) === today ? formatTime(at) : `${formatDate(at, locale, "short")} ${formatTime(at)}`;

  // The parts file's range opens on the day shown, today unless another was chosen.
  const asDate = (value: unknown) => (typeof value === "string" && parseDateInput(value) ? value : day);
  const fileFrom = asDate(params.from);
  const fileTo = asDate(params.to);
  const fileBranch =
    params.partsBranch === "all" || branches.some((b) => b.id === params.partsBranch)
      ? (params.partsBranch as string)
      : branch.id;
  const fileInvalid = params.partsInvalid === "1" || !exportRange(fileFrom, fileTo);

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-end gap-x-4 gap-y-3 px-1 sm:px-2">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-[28px] leading-[1.2] font-medium tracking-[-0.02em]">{t("title")}</h1>
          <p className="text-muted-foreground">
            {dayLine} · {t("allBranches")}
          </p>
        </div>
        <nav aria-label={t("pickDay")} className="flex min-w-0 items-center gap-2 max-sm:basis-full">
          {day < today && (
            <Link href={link(branch.id, today)} className="mr-1 px-1 text-[15px] font-medium text-primary-lo hover:underline">
              {t("today")}
            </Link>
          )}
          <Link href={link(branch.id, addDaysInput(day, -1))} className={`${DAY_STEP} hover:bg-card/70`}>
            <ChevronLeft className="size-[18px] text-muted-foreground" aria-hidden />
            <span className="max-sm:sr-only">{t("previousDay")}</span>
          </Link>
          <DayPicker day={day} max={today} branchId={branch.id} label={t("pickDay")} />
          {day < today ? (
            <Link href={link(branch.id, addDaysInput(day, 1))} className={`${DAY_STEP} hover:bg-card/70`}>
              <span className="max-sm:sr-only">{t("nextDay")}</span>
              <ChevronRight className="size-[18px] text-muted-foreground" aria-hidden />
            </Link>
          ) : (
            // Today is the last day there is.
            <span aria-disabled className={`${DAY_STEP} bg-card/45 text-faint/70`}>
              <span className="max-sm:sr-only">{t("nextDay")}</span>
              <ChevronRight className="size-[18px]" aria-hidden />
            </span>
          )}
        </nav>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* What still waits, at every Branch, oldest first. */}
          <section className="rounded-card bg-card px-1 pt-4 pb-2 shadow-card sm:px-2 sm:pt-5">
            <SectionTitle icon={Hourglass} title={t("waitingHeading")} count={waiting.length} className="px-3 sm:px-4">
              <Link
                href="/requisitions"
                className="flex min-h-9 items-center gap-1 self-center text-sm font-medium whitespace-nowrap text-primary-lo hover:underline"
              >
                {t("allRequisitions")}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </SectionTitle>
            {waiting.length === 0 ? (
              <p className="flex items-center gap-2.5 px-3 pt-1 pb-3 text-muted-foreground sm:px-4">
                <CircleCheck className="size-[18px] flex-none text-ok" strokeWidth={1.75} aria-hidden />
                {t("noWaitingAll")}
              </p>
            ) : (
              <>
                <div aria-hidden className={`mt-3 ${COLUMN_HEAD} ${WAIT_COLUMNS}`}>
                  <span>{t("colCar")}</span>
                  <span>{t("colWork")}</span>
                  <span>{t("branch")}</span>
                  <span>{t("colAsked")}</span>
                  <span>{t("colStatus")}</span>
                </div>
                <ul className="max-sm:mt-2">
                  {waiting.map((requisition) => (
                    <li key={requisition.id} className="border-t first:border-t-0 sm:first:border-t-0">
                      <WaitingRow
                        requisition={requisition}
                        branch={branchName.get(requisition.branchId) ?? ""}
                        asked={askedAt(requisition.createdAt)}
                        t={t}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {unpriced > 0 && unpricedAt && (
              <p className="mx-2 mt-1 mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[14px] bg-warn/10 px-4 py-2.5 text-[15px] font-medium text-warn">
                <TriangleAlert className="size-[18px] flex-none" strokeWidth={1.75} aria-hidden />
                <span className="min-w-0 flex-1 basis-56">{t("unpricedAlert", { count: unpriced })}</span>
                <Link
                  href={link(unpricedAt, day, "#parts")}
                  className="flex items-center gap-1 whitespace-nowrap underline underline-offset-[3px]"
                >
                  {t("seeRows")}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </p>
            )}
          </section>

          {/* Each Branch at a glance: the day's four figures on one line. */}
          <section className="rounded-card bg-card px-1 pt-4 pb-2 shadow-card sm:px-2 sm:pt-5">
            <SectionTitle icon={Store} title={t("branchesTitle")} className="px-3 sm:px-4" />
            <div aria-hidden className={`mt-3 ${COLUMN_HEAD} ${BRANCH_COLUMNS}`}>
              <span>{t("branch")}</span>
              <span className="text-right">{t("carsIn")}</span>
              <span className="text-right">{t("carsDone")}</span>
              <span className="text-right">{t("waiting")}</span>
              <span className="text-right">{t("partsCost")}</span>
            </div>
            <ul className="max-sm:mt-2">
              {listed.map((row) => {
                const chosen = row.branch.id === branch.id;
                const Chevron = chosen ? ChevronDown : ChevronRight;
                return (
                  <li key={row.branch.id} className={cn("border-t first:border-t-0", chosen && "border-transparent [&+li]:border-transparent")}>
                    <Link
                      href={link(row.branch.id, day, "#branch-day")}
                      aria-current={chosen ? "true" : undefined}
                      className={cn(ROW, "grid-cols-4", BRANCH_COLUMNS, chosen && "bg-primary-soft hover:bg-primary-soft")}
                    >
                      <span className="col-span-full flex items-center gap-2 font-medium sm:col-span-1">
                        <span className="min-w-0 truncate">{row.branch.name}</span>
                        {!row.branch.active && <span className="text-[13px] font-normal text-muted-foreground">{t("closed")}</span>}
                        <Chevron className="ml-auto size-4 text-faint sm:hidden" aria-hidden />
                      </span>
                      <Figure label={t("carsIn")} value={row.overview.carsIn.length} />
                      <Figure label={t("carsDone")} value={row.overview.carsDone.length} />
                      <Figure label={t("waiting")} value={row.overview.waiting.length} warn />
                      <Figure
                        label={t("partsCost")}
                        value={row.overview.totalSatang}
                        money
                        note={row.overview.unpriced ? t("plusUnpriced", { count: row.overview.unpriced }) : undefined}
                      />
                      <Chevron className="size-4 text-faint max-sm:hidden" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
            {listed.length > 1 && (
              <div className={cn("mt-0.5 grid grid-cols-4 items-center gap-x-4 gap-y-1.5 border-t border-foreground/15 px-3 py-3 sm:px-4", BRANCH_COLUMNS)}>
                <span className="col-span-full font-semibold sm:col-span-1">{t("totalBranches", { count: listed.length })}</span>
                <Figure label={t("carsIn")} value={sum((o) => o.carsIn.length)} strong />
                <Figure label={t("carsDone")} value={sum((o) => o.carsDone.length)} strong />
                <Figure label={t("waiting")} value={waiting.length} strong />
                <Figure label={t("partsCost")} value={sum((o) => o.totalSatang)} money strong />
              </div>
            )}
          </section>

          {/* The chosen Branch's day. */}
          <h2 id="branch-day" className="flex scroll-mt-6 flex-wrap items-baseline gap-x-3 px-1 pt-2 sm:px-2">
            <span className="text-xl font-semibold">{branch.name}</span>
            <span className="text-base font-normal text-muted-foreground">{dayLine}</span>
          </h2>

          <section className="grid rounded-card bg-card shadow-card max-sm:divide-y sm:grid-cols-2 sm:divide-x">
            <div className="min-w-0 px-1 pt-4 pb-2 sm:px-2 sm:pt-5">
              <SectionTitle icon={LogIn} title={t("carsInTitle")} count={overview.carsIn.length} className="px-3 pb-2 sm:px-4" />
              {overview.carsIn.length === 0 ? (
                <Empty>{t("noCarsIn")}</Empty>
              ) : (
                <ul>
                  {overview.carsIn.map((visit) => (
                    <li key={visit.id} className="border-t first:border-t-0">
                      <Link href={`/visits/${visit.id}`} className={`${ROW} grid-cols-[104px_minmax(0,1fr)_auto]`}>
                        <span>
                          <PlateChip plate={visit.car.plate} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate">{visit.symptom}</span>
                          <span className="block text-[13px] text-muted-foreground tabular-nums">{formatVisitNumber(visit.number)}</span>
                        </span>
                        <span className="text-sm text-muted-foreground tabular-nums">{formatTime(visit.openedAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0 px-1 pt-4 pb-2 sm:px-2 sm:pt-5">
              <SectionTitle icon={CircleCheck} title={t("carsDoneTitle")} count={overview.carsDone.length} className="px-3 pb-2 sm:px-4" />
              {overview.carsDone.length === 0 ? (
                <Empty>{t("noCarsDone")}</Empty>
              ) : (
                <ul>
                  {overview.carsDone.map((visit) => (
                    <li key={visit.id} className="border-t first:border-t-0">
                      <Link href={`/visits/${visit.id}`} className={`${ROW} grid-cols-[104px_minmax(0,1fr)_auto]`}>
                        <span>
                          <PlateChip plate={visit.car.plate} />
                        </span>
                        <span className="text-sm text-muted-foreground tabular-nums">{formatVisitNumber(visit.number)}</span>
                        {visit.closedAt && (
                          <span className="text-sm text-muted-foreground tabular-nums">{formatTime(visit.closedAt)}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section id="parts" className="scroll-mt-6 rounded-card bg-card px-1 pt-4 pb-2 shadow-card sm:px-2 sm:pt-5">
            <SectionTitle icon={Package} title={t("partsTitle")} count={overview.parts.length} className="px-3 sm:px-4" />
            {overview.parts.length === 0 ? (
              <Empty className="pt-2">{t("noParts")}</Empty>
            ) : (
              <>
                <div aria-hidden className={`mt-3 ${COLUMN_HEAD} ${PART_COLUMNS}`}>
                  <span>{t("colPart")}</span>
                  <span>{t("colCar")}</span>
                  <span>{t("colJob")}</span>
                  <span>{t("colMechanic")}</span>
                  <span className="text-right">{t("colPrice")}</span>
                </div>
                <ul className="max-sm:mt-2">
                  {overview.parts.map((row, index) => (
                    <li key={`${row.requisitionId}-${index}`} className="border-t first:border-t-0">
                      <Link
                        href={`/requisitions/${row.requisitionId}`}
                        className={cn(ROW, "grid-cols-[minmax(0,1fr)_auto]", PART_COLUMNS)}
                      >
                        <span className="min-w-0 truncate">{t("partLine", { name: row.partName, quantity: row.quantity })}</span>
                        <span className="max-sm:order-3">
                          {row.plate ? <PlateChip plate={row.plate} /> : <WorkshopMark label={t("workshopUse")} />}
                        </span>
                        <span className="min-w-0 truncate text-sm text-muted-foreground tabular-nums max-sm:order-4">
                          {[row.workTitle, row.visitNumber != null ? formatVisitNumber(row.visitNumber) : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <span className="min-w-0 truncate text-sm text-muted-foreground max-sm:order-5 max-sm:col-span-full">
                          {row.mechanicName}
                        </span>
                        <span className={cn("text-right tabular-nums max-sm:order-2", row.totalSatang == null && "text-sm text-warn")}>
                          {row.totalSatang == null ? t("noPrice") : formatBaht(row.totalSatang)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mx-3 mt-1 flex flex-wrap items-baseline gap-x-3 border-t pt-3 pb-2 sm:mx-4">
                  <span className="font-medium">{t("total")}</span>
                  {overview.unpriced > 0 && (
                    <span className="text-sm text-muted-foreground max-sm:order-last max-sm:basis-full">
                      {t("unpricedNote", { count: overview.unpriced })}
                    </span>
                  )}
                  <span className="ml-auto text-[22px] font-semibold tracking-[-0.01em] tabular-nums">
                    {formatBaht(overview.totalSatang)}
                  </span>
                </p>
              </>
            )}
          </section>
        </div>

        {/* To read: flat on a darker grey, no lift. */}
        <aside aria-label={t("aside")} className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
          {overview.parts.length === 0 ? (
            <RailSection icon={Coins} title={t("partsCost")} trailing={branch.name}>
              <p className="text-sm text-muted-foreground">{t("noParts")}</p>
            </RailSection>
          ) : (
            <>
              <RailSection icon={CarFront} title={t("byCarCost")} trailing={branch.name}>
                <GroupRows groups={overview.byCar} plates workshopLabel={t("workshopUse")} t={t} />
              </RailSection>
              <RailSection icon={Wrench} title={t("byMechanicCost")} trailing={branch.name}>
                <GroupRows groups={overview.byMechanic} workshopLabel="" t={t} />
              </RailSection>
            </>
          )}
          <RailSection icon={FileSpreadsheet} title={t("fileTitle")} hint={t("fileHint")}>
            {/* Keyed so its choices follow the Overview when it moves to another Branch or day:
                an uncontrolled field keeps its first defaultValue otherwise. */}
            <form
              key={`${fileBranch}|${fileFrom}|${fileTo}`}
              action="/overview/parts"
              method="get"
              className="grid grid-cols-2 gap-2"
            >
              <label className="col-span-full flex flex-col gap-1 text-[13px] text-muted-foreground">
                {t("branch")}
                <select name="branch" defaultValue={fileBranch} className={RAIL_FIELD}>
                  {branches.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                      {option.active ? "" : ` (${t("closed")})`}
                    </option>
                  ))}
                  <option value="all">{t("allBranches")}</option>
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-[13px] text-muted-foreground">
                {t("from")}
                <input type="date" name="from" defaultValue={fileFrom} max={today} required className={`${RAIL_FIELD} px-2`} />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-[13px] text-muted-foreground">
                {t("to")}
                <input type="date" name="to" defaultValue={fileTo} max={today} required className={`${RAIL_FIELD} px-2`} />
              </label>
              {/* White and small: a button in the rail is never the filled blue. */}
              <button
                type="submit"
                className="col-span-full mt-1 flex h-11 w-fit items-center gap-2 rounded-[12px] bg-card px-3.5 text-[15px] font-medium hover:bg-card/70"
              >
                <Download className="size-4" strokeWidth={1.75} aria-hidden />
                {t("download")}
              </button>
            </form>
            {fileInvalid && (
              <p role="alert" className="text-sm text-bad">
                {t("invalidRange", { days: MAX_EXPORT_DAYS })}
              </p>
            )}
          </RailSection>
        </aside>
      </div>
    </div>
  );
}

/** One Parts Requisition still in the parts room, as one line that opens it. */
function WaitingRow({ requisition, branch, asked, t }: { requisition: RequisitionView; branch: string; asked: string; t: T }) {
  const parts = requisition.lines.map((line) =>
    t("partLine", { name: line.givenName ?? line.name, quantity: line.givenQuantity ?? line.quantity }),
  );
  // For a car, the work names it; for the workshop, its first part does.
  const title = requisition.plate && requisition.workTitle ? requisition.workTitle : parts.shift();
  const handed = requisition.status === "HANDED_OVER";
  return (
    <Link href={`/requisitions/${requisition.id}`} className={cn(ROW, "grid-cols-[auto_minmax(0,1fr)]", WAIT_COLUMNS)}>
      <span>{requisition.plate ? <PlateChip plate={requisition.plate} /> : <WorkshopMark label={t("workshopUse")} />}</span>
      <span className="min-w-0 max-sm:order-3 max-sm:col-span-full">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {[...parts, requisition.requestedByName].join(" · ")}
        </span>
      </span>
      <span className="truncate text-sm text-muted-foreground max-sm:order-4">{branch}</span>
      <span className="text-sm text-muted-foreground tabular-nums max-sm:order-5 max-sm:text-right">{asked}</span>
      <span
        className={cn(
          "flex w-fit items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-medium whitespace-nowrap max-sm:order-2 max-sm:justify-self-end",
          handed ? "bg-muted text-muted-foreground" : "bg-warn/10 text-warn",
        )}
      >
        <i aria-hidden className="size-[7px] rounded-full bg-current" />
        {t(handed ? "statusHanded" : "statusWaiting")}
      </span>
      <ChevronRight className="size-4 text-faint max-sm:hidden" aria-hidden />
    </Link>
  );
}

/** One of a Branch's figures: its label shows only where no column heading does. */
function Figure({
  label,
  value,
  money = false,
  warn = false,
  strong = false,
  note,
}: {
  label: string;
  value: number;
  money?: boolean;
  warn?: boolean;
  strong?: boolean;
  note?: string;
}) {
  return (
    <span className="min-w-0 sm:text-right">
      <span className="block text-xs text-muted-foreground sm:sr-only">{label}</span>
      <span
        className={cn(
          "block text-[17px] tabular-nums",
          strong ? "font-semibold" : value === 0 ? "font-normal text-faint" : "font-medium",
          warn && value > 0 && "text-warn",
        )}
      >
        {money ? formatBaht(value) : value}
      </span>
      {note && <span className="block text-xs text-muted-foreground">{note}</span>}
    </span>
  );
}

function WorkshopMark({ label }: { label: string }) {
  return (
    <span className="flex w-fit items-center gap-1.5 rounded-[5px] bg-muted px-2 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground">
      <Package className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}

function Empty({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("px-3 pb-3 text-[15px] text-muted-foreground sm:px-4", className)}>{children}</p>;
}

/** The day's parts cost split one way, as white rows on the rail. */
function GroupRows({
  groups,
  plates = false,
  workshopLabel,
  t,
}: {
  groups: PartGroup[];
  plates?: boolean;
  workshopLabel: string;
  t: T;
}) {
  return (
    <ul className="flex flex-col gap-1.5">
      {groups.map((group) => (
        <li key={group.key} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[12px] bg-card px-3 py-2 text-[15px]">
          <span className="min-w-0 truncate">
            {plates && group.label ? <PlateChip plate={group.label} /> : group.label || workshopLabel}
          </span>
          <span className="text-[13px] text-muted-foreground tabular-nums">{t("pieces", { count: group.quantity })}</span>
          <span className="min-w-[64px] text-right font-medium whitespace-nowrap tabular-nums">
            {formatBaht(group.totalSatang)}
            {group.unpriced > 0 && (
              <span className="block text-xs font-normal text-warn">{t("plusUnpriced", { count: group.unpriced })}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
