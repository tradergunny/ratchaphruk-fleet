import {
  CarFront,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Coins,
  Download,
  FileSpreadsheet,
  LogIn,
  Package,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { WorkshopMark } from "@/components/blocks/workshop-mark";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { addDaysInput, formatDate, formatTime, formatWeekday, parseDateInput, todayInput } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { exportRange, MAX_EXPORT_DAYS } from "@/lib/office";
import { dailyOverview, overviewBranches, type PartGroup } from "@/lib/overview";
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
const PART_COLUMNS = "sm:grid-cols-[minmax(0,1.5fr)_112px_minmax(0,1fr)_minmax(0,0.9fr)_96px]";
const RAIL_FIELD = `${INPUT_CLASS} h-11 border-transparent text-[15px] text-foreground`;

type T = Awaited<ReturnType<typeof getTranslations<"overview">>>;

// A Branch's day (issue 20, the Daily Overview; CONTEXT.md): what a row of
// แต่ละสาขาวันนี้ on the Manager's home opens (founder's choice, 2026-12-09).
// One Branch and one day: the cars in and the cars finished, the parts signed
// for, their cost by car and by Mechanic, and the parts Excel. Two sides
// (DESIGN.md, the Two Sides Rule): rows to open at the left, the cost and the
// file in the grey rail at the right. A trail leads back to the home; the
// Branch chips and the day steps sit on the ground. Nothing is computed here
// that lib/overview.ts does not already give.
export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const { session } = await tenantContext("overview.view");
  const params = await searchParams;
  const actor = actorOf(session);
  const [t, tHome, rawLocale] = await Promise.all([getTranslations("overview"), getTranslations("nav"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const branches = await overviewBranches(actor);
  const today = todayInput();
  const asked = typeof params.date === "string" && parseDateInput(params.date) ? params.date : today;
  const day = asked > today ? today : asked;
  const branch = branches.find((b) => b.id === params.branch) ?? branches.find((b) => b.active) ?? branches[0];
  if (!branch) {
    return <p className="px-2 text-muted-foreground">{t("noBranches")}</p>;
  }
  const overview = (await dailyOverview(actor, branch.id, day))!;
  // A closed Branch is offered only while it is the one shown.
  const chips = branches.filter((b) => b.active || b.id === branch.id);

  const dayDate = parseDateInput(day)!;
  const dayLine = `${formatWeekday(dayDate, locale)} · ${formatDate(dayDate, locale)}`;
  const link = (branchId: string, date: string) =>
    `/overview?${new URLSearchParams(date === today ? { branch: branchId } : { branch: branchId, date })}`;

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
      {/* The way back, in words. */}
      <nav aria-label={t("trail")} className="-mb-1 px-1 sm:px-2">
        <ol className="flex flex-wrap items-center gap-x-2 text-[15px] text-muted-foreground">
          <li>
            <Link href="/" className="flex min-h-9 items-center gap-1 font-medium text-primary-lo hover:underline">
              <ChevronLeft className="size-4" aria-hidden />
              {tHome("home")}
            </Link>
          </li>
          <li aria-hidden className="text-faint">
            ›
          </li>
          <li aria-current="page" className="font-medium text-foreground">
            {branch.name}
          </li>
        </ol>
      </nav>

      <header className="flex flex-wrap items-end gap-x-4 gap-y-3 px-1 sm:px-2">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="flex flex-wrap items-baseline gap-x-2.5 text-[28px] leading-[1.2] font-medium tracking-[-0.02em]">
            {branch.name}
            {!branch.active && <span className="text-base font-normal tracking-normal text-muted-foreground">{t("closed")}</span>}
          </h1>
          <p className="text-muted-foreground">{dayLine}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 max-sm:basis-full">
          {chips.length > 1 && (
            <nav aria-label={t("pickBranch")} className="flex flex-wrap gap-1.5">
              {chips.map((option) => (
                <Link
                  key={option.id}
                  href={link(option.id, day)}
                  aria-current={option.id === branch.id ? "true" : undefined}
                  className={cn(
                    "flex h-11 items-center rounded-full px-4 text-[15px] whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    option.id === branch.id
                      ? "bg-foreground font-medium text-background"
                      : "bg-card text-muted-foreground hover:bg-card/70 hover:text-foreground",
                  )}
                >
                  {option.name}
                </Link>
              ))}
            </nav>
          )}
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
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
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
