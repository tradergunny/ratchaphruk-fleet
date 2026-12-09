import { CarFront, ChevronRight, Clock, LogOut, Store } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { statusBoard, type CarStatus, type OpenVisitWithStatus } from "@/lib/car-status";
import { formatDate, formatDayMonth, formatTime, formatWeekday, type DateLocale } from "@/lib/dates";
import { actorOf, tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";

/**
 * The open statuses in the order the board lists them: what is held up
 * first (parts the parts room has not handed over), then what nobody has
 * started, then what is being worked on. The tally keeps the same order.
 */
const GROUPS = ["WAITING_PARTS", "WAITING", "REPAIRING"] as const satisfies readonly CarStatus[];
type OpenStatus = (typeof GROUPS)[number];

/** A group's band, in its pill's own tone (components/blocks/car-status-pill.tsx). Never blue. */
const BAND: Record<OpenStatus, { band: string; dot: string; count: string }> = {
  WAITING_PARTS: { band: "bg-warn/10 text-warn", dot: "bg-warn", count: "" },
  WAITING: { band: "bg-muted text-muted-foreground", dot: "bg-faint", count: "" },
  REPAIRING: { band: "bg-muted text-foreground", dot: "bg-foreground", count: "text-muted-foreground" },
};

const groupId = (status: OpenStatus) => `status-${status.toLowerCase().replace("_", "-")}`;
const LEFT_TODAY_ID = "left-today";

// The Manager's status board (สถานะรถ): every car in the workshop now, at
// every Branch, with where its repair stands, and the cars that left today.
// Nothing here is typed in: the status is read from what staff already
// record (lib/car-status.ts). A tally to read from across the room, then two
// sides (DESIGN.md): the cars to open at the left, grouped by status with
// the longest wait first, and the day to read in the grey rail at the right.
// A car opens its Visit as the side sheet, over this board.
export default async function StatusPage() {
  const { session } = await tenantContext("status.view");
  const [t, tHome, tStatus, rawLocale] = await Promise.all([
    getTranslations("statusBoard"),
    getTranslations("home"),
    getTranslations("carStatus"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const now = new Date();
  const board = await statusBoard(actorOf(session), now);

  // The board's cars come oldest first, so each group keeps its longest wait on top.
  const groups = GROUPS.map((status) => ({
    status,
    visits: board.inWorkshop.filter((visit) => visit.status === status),
  }));
  const lastDone = board.leftToday.find((visit) => visit.status === "DONE");

  // How the cars in the workshop split between Branches, in the Branches' own order of arrival.
  const branches = new Map<string, { name: string; cars: number; waitingParts: number }>();
  for (const visit of board.inWorkshop) {
    const branch = branches.get(visit.branchId) ?? { name: visit.branchName, cars: 0, waitingParts: 0 };
    branch.cars += 1;
    if (visit.status === "WAITING_PARTS") branch.waitingParts += 1;
    branches.set(visit.branchId, branch);
  }
  const byBranch = [...branches.values()].sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      {/* A board left open on a screen keeps up with the workshop. */}
      <AutoRefresh seconds={30} />
      <header className="flex flex-wrap items-end gap-x-4 gap-y-1 px-1 sm:px-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">{t("title")}</h1>
          <p className="text-muted-foreground">
            {formatWeekday(now, locale)} · {formatDate(now, locale)} · {tHome("allBranches")}
          </p>
        </div>
        <Fact icon={Clock} label={t("asOf", { time: formatTime(now) })} className="text-sm text-muted-foreground tabular-nums" />
      </header>

      {/* The tally: one card, a figure under each status pill, parted by hairlines. */}
      <ul className="grid grid-cols-2 overflow-hidden rounded-card bg-card shadow-card lg:grid-cols-4">
        {groups.map(({ status, visits }) => (
          <Tally
            key={status}
            href={visits.length > 0 ? `#${groupId(status)}` : undefined}
            pill={<CarStatusPill status={status} />}
            value={visits.length}
            unit={t("cars", { count: visits.length })}
            warn={status === "WAITING_PARTS" && visits.length > 0}
            note={
              visits.length === 0
                ? undefined
                : visits[0].days > 0
                  ? t("longest", { days: tStatus("days", { count: visits[0].days }) })
                  : t("allToday")
            }
          />
        ))}
        <Tally
          href={board.leftToday.length > 0 ? `#${LEFT_TODAY_ID}` : undefined}
          pill={<CarStatusPill status="DONE" />}
          value={board.counts.doneToday}
          unit={t("cars", { count: board.counts.doneToday })}
          note={lastDone ? t("doneLatest", { time: formatTime(lastDone.closedAt) }) : t("doneNone")}
        />
      </ul>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-card bg-card px-1 pt-5 pb-2 shadow-card sm:px-2">
          <SectionTitle
            icon={CarFront}
            title={t("inWorkshopTitle")}
            count={board.inWorkshop.length}
            hint={t("inWorkshopHint")}
            className="px-3 sm:px-4"
          />
          {board.inWorkshop.length === 0 && (
            <p className="px-3 pt-2 pb-3 text-sm text-muted-foreground sm:px-4">{t("inWorkshopEmpty")}</p>
          )}
          {groups.map(
            ({ status, visits }) =>
              visits.length > 0 && (
                <section key={status} id={groupId(status)} className="mt-4 scroll-mt-4" aria-labelledby={`${groupId(status)}-title`}>
                  <h3
                    id={`${groupId(status)}-title`}
                    className={cn("flex items-center gap-2.5 rounded-[14px] px-3 py-2 font-medium sm:px-4", BAND[status].band)}
                  >
                    <i aria-hidden className={cn("size-[9px] flex-none rounded-full", BAND[status].dot)} />
                    <span className="min-w-0 flex-1 text-base">{tStatus(status)}</span>
                    <span className={cn("text-sm font-normal tabular-nums", BAND[status].count)}>
                      {visits.length} {t("cars", { count: visits.length })}
                    </span>
                  </h3>
                  <ul className="divide-y">
                    {visits.map((visit) => (
                      <li key={visit.id}>
                        <CarRow visit={visit} locale={locale} />
                      </li>
                    ))}
                  </ul>
                </section>
              ),
          )}
        </section>

        {/* The day, to read (DESIGN.md, the Two Sides Rule): flat on a darker grey, no lift. */}
        <aside aria-label={t("aside")} className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
          <RailSection
            id={LEFT_TODAY_ID}
            icon={LogOut}
            title={t("leftTodayTitle")}
            trailing={`${board.leftToday.length} ${t("cars", { count: board.leftToday.length })}`}
          >
            {board.leftToday.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("leftTodayEmpty")}</p>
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
                            visit.status === "DONE" ? "font-medium" : "text-muted-foreground",
                          )}
                        >
                          <i
                            aria-hidden
                            className={cn("size-2 flex-none rounded-full", visit.status === "DONE" ? "bg-ok" : "bg-faint")}
                          />
                          {tStatus(visit.status)}
                        </span>
                        {byBranch.length > 1 && (
                          <span className="block truncate text-[13px] text-muted-foreground">{visit.branchName}</span>
                        )}
                      </span>
                      <time className="text-sm text-muted-foreground tabular-nums">{formatTime(visit.closedAt)}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </RailSection>

          {/* Only worth saying when the cars are at more than one Branch. */}
          {byBranch.length > 1 && (
            <RailSection icon={Store} title={t("byBranchTitle")}>
              <ul className="flex flex-col gap-1.5">
                {byBranch.map((branch) => (
                  <li key={branch.name} className="flex items-baseline gap-2.5 tabular-nums">
                    <span className="min-w-0 flex-1 truncate font-medium">{branch.name}</span>
                    {branch.waitingParts > 0 && (
                      <span className="text-sm text-warn">
                        {tStatus("WAITING_PARTS")} {branch.waitingParts}
                      </span>
                    )}
                    <span>
                      {branch.cars} {t("cars", { count: branch.cars })}
                    </span>
                  </li>
                ))}
              </ul>
            </RailSection>
          )}
        </aside>
      </div>
    </div>
  );
}

/**
 * One figure of the tally, large enough to read from across the room, under
 * the status pill it counts. It leads down to its cars when there are any.
 * Rust only while cars are held up.
 */
function Tally({
  href,
  pill,
  value,
  unit,
  note,
  warn = false,
}: {
  href?: string;
  pill: ReactNode;
  value: number;
  unit: string;
  /** Left out when there is nothing to add to a zero. */
  note?: string;
  warn?: boolean;
}) {
  const body = (
    <>
      {pill}
      <span className="flex items-baseline gap-2">
        <span
          className={cn(
            "text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] tabular-nums sm:text-[44px]",
            warn && "text-warn",
            // A zero steps back, so the figures that count are the ones read first.
            value === 0 && "text-faint/60",
          )}
        >
          {value}
        </span>
        <span className="text-muted-foreground">{unit}</span>
      </span>
      {note && <span className="text-sm text-muted-foreground tabular-nums">{note}</span>}
    </>
  );
  const box = "flex h-full flex-col items-start gap-1.5 px-4 pt-4 pb-[18px] sm:px-7 sm:pt-5 sm:pb-[22px]";
  return (
    // Hairlines between the four: one down the middle on a narrow screen, three from 1024px up.
    <li className="border-border max-lg:even:border-l max-lg:[&:nth-child(n+3)]:border-t lg:border-l lg:first:border-l-0">
      {href ? (
        <a href={href} className={cn(box, "hover:bg-muted")}>
          {body}
        </a>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

/** One car in the workshop: its plate, what is wrong, where, and how long it has been in. */
async function CarRow({ visit, locale }: { visit: OpenVisitWithStatus; locale: DateLocale }) {
  const [t, tStatus] = await Promise.all([getTranslations("statusBoard"), getTranslations("carStatus")]);
  // A car that came in today says at what time; an older one says which day.
  const cameIn = visit.days > 0 ? formatDayMonth(visit.openedAt, locale) : formatTime(visit.openedAt);
  return (
    <Link
      href={`/visits/${visit.id}`}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-3 hover:bg-muted sm:grid-cols-[112px_minmax(0,1fr)_minmax(0,132px)_104px_16px] sm:px-4 sm:py-[13px]"
    >
      <span>
        <PlateChip plate={visit.car.plate} />
      </span>
      <span className="min-w-0 max-sm:col-span-2 max-sm:row-start-2">
        <span className="block truncate text-base">{visit.symptom}</span>
        <span className="block text-[13.5px] text-muted-foreground tabular-nums sm:truncate">
          {formatVisitNumber(visit.number)} · {t("workCount", { count: visit.workCount })}
          {/* The Branch has its own column from 640px up. */}
          <span className="sm:hidden"> · {visit.branchName}</span>
          {visit.partsWaiting > 0 && (
            <>
              {" · "}
              <span className="text-warn">{t("partsWaiting", { count: visit.partsWaiting })}</span>
            </>
          )}
        </span>
      </span>
      <Fact icon={Store} label={visit.branchName} className="min-w-0 text-sm text-muted-foreground max-sm:hidden [&]:truncate" />
      <span className="flex items-baseline justify-end gap-2 text-right leading-tight tabular-nums max-sm:col-start-2 max-sm:row-start-1 sm:flex-col-reverse sm:items-end sm:gap-0.5">
        <span className="text-[13px] text-muted-foreground">{t("cameIn", { when: cameIn })}</span>
        {visit.days > 0 ? (
          <span className="text-[19px] font-semibold tracking-[-0.01em]">{tStatus("days", { count: visit.days })}</span>
        ) : (
          <span className="text-base text-muted-foreground">{t("today")}</span>
        )}
      </span>
      <ChevronRight className="size-4 text-faint max-sm:hidden" aria-hidden />
    </Link>
  );
}
