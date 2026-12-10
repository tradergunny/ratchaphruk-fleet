import {
  ArrowRight,
  CarFront,
  ChevronRight,
  CircleCheck,
  Clock,
  Hourglass,
  LogOut,
  Store,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { WorkshopMark } from "@/components/blocks/workshop-mark";
import type { Locale } from "@/i18n/config";
import {
  daysIn,
  type CarStatus,
  type OpenVisitWithStatus,
} from "@/lib/car-status";
import {
  formatDate,
  formatDayMonth,
  formatTime,
  formatWeekday,
  type DateLocale,
} from "@/lib/dates";
import { managerHome } from "@/lib/manager-home";
import { formatBaht } from "@/lib/money";
import { normalizePlate } from "@/lib/normalize";
import type { RequisitionView } from "@/lib/requisitions";
import { actorOf, type AppSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { FoundCars } from "./found-cars";
import { PlateSearch } from "./plate-search";

type T = Awaited<ReturnType<typeof getTranslations<"managerHome">>>;

/**
 * The open statuses in the order the cars are listed: what is held up first
 * (parts the parts room has not handed over), then what nobody has started,
 * then what is being worked on. The tally keeps the same order.
 */
const GROUPS = [
  "WAITING_PARTS",
  "WAITING",
  "REPAIRING",
] as const satisfies readonly CarStatus[];
type OpenStatus = (typeof GROUPS)[number];

/** A group's band and dot, in its pill's own tone (components/blocks/car-status-pill.tsx). Never blue. */
const BAND: Record<OpenStatus, { band: string; dot: string; count: string }> = {
  WAITING_PARTS: { band: "bg-warn/10 text-warn", dot: "bg-warn", count: "" },
  WAITING: {
    band: "bg-muted text-muted-foreground",
    dot: "bg-faint",
    count: "",
  },
  REPAIRING: {
    band: "bg-muted text-foreground",
    dot: "bg-foreground",
    count: "text-muted-foreground",
  },
};
const groupId = (status: OpenStatus) =>
  `cars-${status.toLowerCase().replace("_", "-")}`;

/** How many requisitions the first card shows before it is cut: where the eye stops. */
const WAITING_SHOWN = 5;
/** A requisition waiting this many days or more is late, and says so in rust. */
const LATE_DAYS = 2;

// A row that leads on: the whole line is the link.
const ROW =
  "relative grid items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-4";
const COLUMN_HEAD =
  "hidden gap-4 border-b px-4 pb-2 text-[13px] text-faint sm:grid";
const CARD = "rounded-card bg-card px-1 pt-4 pb-2 shadow-card sm:px-2 sm:pt-5";
const WAIT_COLUMNS = "sm:grid-cols-[112px_minmax(0,1fr)_76px_96px_136px_16px]";
const BRANCH_COLUMNS = "sm:grid-cols-[minmax(0,1fr)_88px_88px_96px_136px_16px]";

/**
 * The Manager's home (DESIGN.md, The Manager's home; founder's choice,
 * 2026-12-09), in place of ภาพรวม and สถานะรถ. Three white cards, one per
 * question, always in this order: is anything stuck, how is each Branch
 * today, where are the cars. A Branch's day in detail is one tap away, on
 * its own page. The grey rail is only read. No filled blue: nothing here is
 * the Manager's own next step, until a plate is typed in the search at the
 * head, when the cars found take the cards' place (the counter's own rows).
 */
export async function ManagerHome({
  session,
  typed,
  opened,
  locale,
}: {
  session: AppSession;
  typed: string;
  /** The number of the Visit just opened, to confirm it. */
  opened: number | null;
  locale: Locale;
}) {
  const [t, tVisits] = await Promise.all([
    getTranslations("managerHome"),
    getTranslations("visits"),
  ]);
  const now = new Date();
  const plate = normalizePlate(typed);

  return (
    <div className="flex w-full flex-1 flex-col gap-[18px]">
      <header className="flex flex-wrap items-end gap-x-8 gap-y-4 px-1 sm:px-2">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl leading-[1.2] font-medium tracking-[-0.02em] sm:text-[28px]">
            {formatWeekday(now, locale)} {formatDate(now, locale)}
          </h1>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            <Fact icon={Store} label={t("allBranches")} />
            <Fact
              icon={Clock}
              label={t("asOf", { time: formatTime(now) })}
              className="tabular-nums"
            />
          </p>
        </div>
        <div className="w-full sm:w-[380px]">
          <PlateSearch
            initial={typed}
            head
            placeholder={t("searchPlaceholder")}
          />
        </div>
      </header>

      {opened != null && !plate && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 font-medium text-ok"
        >
          <CircleCheck className="size-5" aria-hidden />
          {tVisits("opened", { number: formatVisitNumber(opened) })}
        </p>
      )}

      {/* While a plate is typed the cards step aside: the cars found are the page. */}
      {plate ? (
        <div className="flex flex-col gap-4">
          <FoundCars session={session} typed={typed} locale={locale} />
        </div>
      ) : (
        <Answers session={session} t={t} locale={locale} now={now} />
      )}
    </div>
  );
}

/** The three cards and the rail. */
async function Answers({
  session,
  t,
  locale,
  now,
}: {
  session: AppSession;
  t: T;
  locale: Locale;
  now: Date;
}) {
  const tStatus = await getTranslations("carStatus");
  const home = await managerHome(actorOf(session), now);
  const { waiting, branches, board } = home;
  const shown = waiting.slice(0, WAITING_SHOWN);
  const branchName = new Map(
    branches.map((branch) => [branch.id, branch.name]),
  );
  const unpriced = branches.reduce((sum, branch) => sum + branch.unpriced, 0);
  const unpricedAt = branches.find((branch) => branch.unpriced > 0)?.id;
  const sum = (pick: (branch: (typeof branches)[number]) => number) =>
    branches.reduce((total, branch) => total + pick(branch), 0);

  // The board's cars come oldest first, so each group keeps its longest wait on top.
  const groups = GROUPS.map((status) => ({
    status,
    visits: board.inWorkshop.filter((visit) => visit.status === status),
  }));
  const lastDone = board.leftToday.find((visit) => visit.status === "DONE");
  const allRequisitions = (
    <Link
      href="/requisitions"
      className="flex min-h-9 items-center gap-1 self-center text-sm font-medium whitespace-nowrap text-primary-lo hover:underline"
    >
      {t("allRequisitions")}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[18px] lg:grid-cols-[minmax(0,1fr)_320px]">
      {/* A home left open on a screen keeps up with the workshop. */}
      <AutoRefresh seconds={30} />
      <div className="flex min-w-0 flex-col gap-[18px]">
        {/* 1. Is anything stuck? */}
        <section className={CARD}>
          <SectionTitle
            icon={Hourglass}
            title={
              <>
                {t("waitingTitle")}
                <span
                  className={cn(
                    "text-sm font-normal tabular-nums",
                    waiting.length > 0 ? "text-warn" : "text-muted-foreground",
                  )}
                >
                  ({waiting.length})
                </span>
              </>
            }
            className="px-3 sm:px-4"
          >
            {/* When the list is cut, the way to all of them sits under it instead. */}
            {waiting.length <= WAITING_SHOWN && allRequisitions}
          </SectionTitle>
          {waiting.length === 0 ? (
            <p className="flex items-center gap-2.5 px-3 pt-1 pb-3 text-muted-foreground sm:px-4">
              <CircleCheck
                className="size-[18px] flex-none text-ok"
                strokeWidth={1.75}
                aria-hidden
              />
              {t("noWaiting")}
            </p>
          ) : (
            <>
              <div
                aria-hidden
                className={`mt-3 ${COLUMN_HEAD} ${WAIT_COLUMNS}`}
              >
                <span>{t("colCar")}</span>
                <span>{t("colWork")}</span>
                <span>{t("colBranch")}</span>
                <span>{t("colWaited")}</span>
                <span>{t("colStatus")}</span>
              </div>
              <ul className="max-sm:mt-2">
                {shown.map((requisition) => (
                  <li
                    key={requisition.id}
                    className="border-t first:border-t-0"
                  >
                    <WaitingRow
                      requisition={requisition}
                      branch={branchName.get(requisition.branchId) ?? ""}
                      now={now}
                      locale={locale}
                      t={t}
                      tStatus={tStatus}
                    />
                  </li>
                ))}
              </ul>
              {waiting.length > WAITING_SHOWN && (
                <p className="mx-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2.5 pb-1.5 text-[15px] text-muted-foreground sm:mx-4">
                  <span className="min-w-0 flex-1">
                    {t("moreWaiting", {
                      count: waiting.length - WAITING_SHOWN,
                    })}
                  </span>
                  {allRequisitions}
                </p>
              )}
            </>
          )}
          {unpriced > 0 && unpricedAt && (
            <p className="mx-2 mt-1 mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[14px] bg-warn/10 px-4 py-2.5 text-[15px] font-medium text-warn">
              <TriangleAlert
                className="size-[18px] flex-none"
                strokeWidth={1.75}
                aria-hidden
              />
              <span className="min-w-0 flex-1 basis-56">
                {t("unpricedAlert", { count: unpriced })}
              </span>
              <Link
                href={`/overview?${new URLSearchParams({ branch: unpricedAt })}#parts`}
                className="flex items-center gap-1 whitespace-nowrap underline underline-offset-[3px]"
              >
                {t("seeRows")}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </p>
          )}
        </section>

        {/* 2. How is each Branch today? A row opens that Branch's day. */}
        <section className={CARD}>
          <SectionTitle
            icon={Store}
            title={t("branchesTitle")}
            className="px-3 sm:px-4"
          />
          <div aria-hidden className={`mt-3 ${COLUMN_HEAD} ${BRANCH_COLUMNS}`}>
            <span>{t("colBranch")}</span>
            <span className="text-right">{t("carsIn")}</span>
            <span className="text-right">{t("carsDone")}</span>
            <span className="text-right">{t("waiting")}</span>
            <span className="text-right">{t("partsCost")}</span>
          </div>
          <ul className="max-sm:mt-2">
            {branches.map((branch) => (
              <li key={branch.id} className="border-t first:border-t-0">
                <Link
                  href={`/overview?${new URLSearchParams({ branch: branch.id })}`}
                  className={cn(ROW, "grid-cols-4", BRANCH_COLUMNS)}
                >
                  <span className="col-span-full flex items-center gap-2 font-medium sm:col-span-1">
                    <span className="min-w-0 truncate">{branch.name}</span>
                    {!branch.active && (
                      <span className="text-[13px] font-normal text-muted-foreground">
                        {t("closed")}
                      </span>
                    )}
                    <ChevronRight
                      className="ml-auto size-4 text-faint sm:hidden"
                      aria-hidden
                    />
                  </span>
                  <Figure label={t("carsIn")} value={branch.carsIn} />
                  <Figure label={t("carsDone")} value={branch.carsDone} />
                  <Figure label={t("waiting")} value={branch.waiting} warn />
                  <Figure
                    label={t("partsCost")}
                    value={branch.totalSatang}
                    money
                    note={
                      branch.unpriced
                        ? t("plusUnpriced", { count: branch.unpriced })
                        : undefined
                    }
                  />
                  <ChevronRight
                    className="size-4 text-faint max-sm:hidden"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
          {branches.length > 1 && (
            <div
              className={cn(
                "mt-0.5 grid grid-cols-4 items-center gap-x-4 gap-y-1.5 border-t border-foreground/15 px-3 py-3 sm:px-4",
                BRANCH_COLUMNS,
              )}
            >
              <span className="col-span-full font-semibold sm:col-span-1">
                {t("totalBranches", { count: branches.length })}
              </span>
              <Figure label={t("carsIn")} value={sum((b) => b.carsIn)} strong />
              <Figure
                label={t("carsDone")}
                value={sum((b) => b.carsDone)}
                strong
              />
              <Figure label={t("waiting")} value={waiting.length} strong />
              <Figure
                label={t("partsCost")}
                value={sum((b) => b.totalSatang)}
                money
                strong
              />
            </div>
          )}
        </section>

        {/* 3. Where are the cars? Last, so it may run long without pushing anything down. */}
        <section id="cars" className={cn(CARD, "scroll-mt-6")}>
          <SectionTitle
            icon={CarFront}
            title={
              <>
                {t("carsTitle")}
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                  {t("cars", { count: board.inWorkshop.length })}
                </span>
              </>
            }
            className="px-3 sm:px-4"
          />
          {board.inWorkshop.length === 0 && (
            <p className="px-3 pt-1 pb-3 text-muted-foreground sm:px-4">
              {t("carsEmpty")}
            </p>
          )}
          {groups.map(
            ({ status, visits }) =>
              visits.length > 0 && (
                <section
                  key={status}
                  id={groupId(status)}
                  className="mt-3 scroll-mt-6"
                  aria-labelledby={`${groupId(status)}-title`}
                >
                  <h3
                    id={`${groupId(status)}-title`}
                    className={cn(
                      "flex items-center gap-2.5 rounded-[14px] px-3 py-2 font-medium sm:px-4",
                      BAND[status].band,
                    )}
                  >
                    <i
                      aria-hidden
                      className={cn(
                        "size-[9px] flex-none rounded-full",
                        BAND[status].dot,
                      )}
                    />
                    <span className="min-w-0 flex-1 text-base">
                      {tStatus(status)}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-normal tabular-nums",
                        BAND[status].count,
                      )}
                    >
                      {t("cars", { count: visits.length })}
                    </span>
                  </h3>
                  <ul className="divide-y">
                    {visits.map((visit) => (
                      <li key={visit.id}>
                        <CarRow
                          visit={visit}
                          locale={locale}
                          t={t}
                          tStatus={tStatus}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ),
          )}
        </section>
      </div>

      {/* The day, to read (DESIGN.md, the Two Sides Rule): flat on a darker grey, no lift. */}
      <aside
        aria-label={t("aside")}
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-card bg-foreground/[0.055] p-4 md:max-lg:grid-cols-2 md:max-lg:gap-x-6"
      >
        <RailSection icon={CarFront} title={t("tallyTitle")}>
          <ul className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {groups.map(({ status, visits }) => (
              <Tally
                key={status}
                href={visits.length > 0 ? `#${groupId(status)}` : undefined}
                dot={BAND[status].dot}
                label={tStatus(status)}
                value={visits.length}
                warn={status === "WAITING_PARTS"}
                note={
                  visits.length === 0
                    ? undefined
                    : visits[0].days > 0
                      ? t("longest", {
                          days: tStatus("days", { count: visits[0].days }),
                        })
                      : t("allToday")
                }
              />
            ))}
            <Tally
              href={board.leftToday.length > 0 ? "#left-today" : undefined}
              dot="bg-ok"
              label={t("doneToday")}
              value={board.counts.doneToday}
              note={
                lastDone
                  ? t("doneLatest", { time: formatTime(lastDone.closedAt) })
                  : undefined
              }
            />
          </ul>
        </RailSection>
        <div className="min-w-0 border-t border-foreground/10 pt-4 md:max-lg:border-t-0 md:max-lg:pt-0">
          <RailSection
            id="left-today"
            icon={LogOut}
            title={t("leftTitle")}
            trailing={t("cars", { count: board.leftToday.length })}
          >
            {board.leftToday.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("leftEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {board.leftToday.map((visit) => (
                  <li key={visit.id}>
                    <Link
                      href={`/visits/${visit.id}`}
                      className="flex min-h-11 items-center gap-3 rounded-[12px] bg-card px-3 py-2 hover:bg-card/70"
                    >
                      <PlateChip plate={visit.car.plate} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "flex items-center gap-[7px] text-sm",
                            visit.status === "DONE"
                              ? "font-medium"
                              : "text-muted-foreground",
                          )}
                        >
                          <i
                            aria-hidden
                            className={cn(
                              "size-2 flex-none rounded-full",
                              visit.status === "DONE" ? "bg-ok" : "bg-faint",
                            )}
                          />
                          {tStatus(visit.status)}
                        </span>
                        {branches.length > 1 && (
                          <span className="block truncate text-[13px] text-muted-foreground">
                            {visit.branchName}
                          </span>
                        )}
                      </span>
                      <time className="text-sm text-muted-foreground tabular-nums">
                        {formatTime(visit.closedAt)}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </RailSection>
        </div>
      </aside>
    </div>
  );
}

/** One Parts Requisition still in the parts room or waiting for a signature, as one line that opens it. */
function WaitingRow({
  requisition,
  branch,
  now,
  locale,
  t,
  tStatus,
}: {
  requisition: RequisitionView;
  branch: string;
  now: Date;
  locale: DateLocale;
  t: T;
  tStatus: Awaited<ReturnType<typeof getTranslations<"carStatus">>>;
}) {
  const parts = requisition.lines.map((line) =>
    t("partLine", {
      name: line.givenName ?? line.name,
      quantity: line.givenQuantity ?? line.quantity,
    }),
  );
  // For a car, the work names it; for the workshop, its first part does.
  const title =
    requisition.plate && requisition.workTitle
      ? requisition.workTitle
      : parts.shift();
  const handed = requisition.status === "HANDED_OVER";
  const days = daysIn(requisition.createdAt, now);
  return (
    <Link
      href={`/requisitions/${requisition.id}`}
      className={cn(ROW, "grid-cols-[auto_minmax(0,1fr)]", WAIT_COLUMNS)}
    >
      <span>
        {requisition.plate ? (
          <PlateChip plate={requisition.plate} />
        ) : (
          <WorkshopMark label={t("workshopUse")} />
        )}
      </span>
      <span className="min-w-0 max-sm:order-3 max-sm:col-span-full">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {[...parts, requisition.requestedByName].join(" · ")}
        </span>
      </span>
      <span className="truncate text-sm text-muted-foreground max-sm:order-4">
        {branch}
      </span>
      {/* How long it has waited, and since when. */}
      <span className="leading-tight tabular-nums max-sm:order-5 max-sm:text-right">
        <span
          className={cn(
            "block text-[15px]",
            days >= LATE_DAYS
              ? "font-medium text-warn"
              : days === 0 && "text-muted-foreground",
          )}
        >
          {days > 0 ? tStatus("days", { count: days }) : t("today")}
        </span>
        <span className="block text-[13px] text-muted-foreground">
          {days > 0
            ? `${formatDayMonth(requisition.createdAt, locale)} ${formatTime(requisition.createdAt)}`
            : formatTime(requisition.createdAt)}
        </span>
      </span>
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

/** One of a Branch's figures: its label shows only where no column heading does. A zero steps back. */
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
      <span className="block text-xs text-muted-foreground sm:sr-only">
        {label}
      </span>
      <span
        className={cn(
          "block text-[17px] tabular-nums",
          strong
            ? "font-semibold"
            : value === 0
              ? "font-normal text-faint"
              : "font-medium",
          warn && value > 0 && "text-warn",
        )}
      >
        {money ? formatBaht(value) : value}
      </span>
      {note && (
        <span className="block text-xs text-muted-foreground">{note}</span>
      )}
    </span>
  );
}

/** One car in the workshop: its plate, what is wrong, where, and how long it has been in. */
function CarRow({
  visit,
  locale,
  t,
  tStatus,
}: {
  visit: OpenVisitWithStatus;
  locale: DateLocale;
  t: T;
  tStatus: Awaited<ReturnType<typeof getTranslations<"carStatus">>>;
}) {
  // A car that came in today says at what time; an older one says which day.
  const cameIn =
    visit.days > 0
      ? formatDayMonth(visit.openedAt, locale)
      : formatTime(visit.openedAt);
  return (
    <Link
      href={`/visits/${visit.id}`}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-3 hover:bg-muted sm:grid-cols-[112px_minmax(0,1fr)_minmax(0,120px)_96px_16px] sm:px-4"
    >
      <span>
        <PlateChip plate={visit.car.plate} />
      </span>
      <span className="min-w-0 max-sm:col-span-2 max-sm:row-start-2">
        <span className="block truncate">{visit.symptom}</span>
        <span className="block text-[13.5px] text-muted-foreground tabular-nums sm:truncate">
          {/* The Branch has its own column from 640px up. */}
          <span className="sm:hidden">{visit.branchName} · </span>
          {formatVisitNumber(visit.number)} ·{" "}
          {t("workCount", { count: visit.workCount })}
          {visit.partsWaiting > 0 && (
            <>
              {" · "}
              <span className="text-warn">
                {t("partsWaiting", { count: visit.partsWaiting })}
              </span>
            </>
          )}
        </span>
      </span>
      <Fact
        icon={Store}
        label={visit.branchName}
        className="min-w-0 text-sm text-muted-foreground max-sm:hidden [&]:truncate"
      />
      <span className="flex items-baseline justify-end gap-2 text-right leading-tight tabular-nums max-sm:col-start-2 max-sm:row-start-1 sm:flex-col-reverse sm:items-end sm:gap-0.5">
        <span className="text-[13px] text-muted-foreground">
          {t("cameIn", { when: cameIn })}
        </span>
        {visit.days > 0 ? (
          <span className="text-[17px] font-semibold">
            {tStatus("days", { count: visit.days })}
          </span>
        ) : (
          <span className="text-[15px] text-muted-foreground">
            {t("today")}
          </span>
        )}
      </span>
      <ChevronRight className="size-4 text-faint max-sm:hidden" aria-hidden />
    </Link>
  );
}

/** One line of the rail's count: a status, how many cars, and a short note. Rust only while cars are held up. */
function Tally({
  href,
  dot,
  label,
  value,
  note,
  warn = false,
}: {
  href?: string;
  dot: string;
  label: string;
  value: number;
  note?: string;
  warn?: boolean;
}) {
  const body = (
    <>
      <i aria-hidden className={cn("size-[9px] flex-none rounded-full", dot)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{label}</span>
        {note && (
          <span className="block truncate text-[13px] text-muted-foreground max-sm:hidden">
            {note}
          </span>
        )}
      </span>
      <span
        className={cn(
          "text-[22px] leading-none font-semibold tracking-[-0.02em] tabular-nums",
          value === 0 ? "text-faint/70" : warn && "text-warn",
        )}
      >
        {value}
      </span>
    </>
  );
  const box =
    "flex min-h-[52px] items-center gap-2.5 rounded-[12px] bg-card px-3 py-2";
  return (
    <li>
      {href ? (
        <a href={href} className={cn(box, "hover:bg-card/70")}>
          {body}
        </a>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}
