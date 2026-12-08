import { CarFront, ChevronRight, CircleCheck, LogOut, Package, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale } from "@/i18n/config";
import { statusBoard } from "@/lib/car-status";
import { formatDate, formatTime, formatWeekday } from "@/lib/dates";
import { actorOf, tenantContext } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";

// The Manager's status board (สถานะรถ): every car in the workshop now, at
// every Branch, with where its repair stands, and the cars that left today.
// Nothing here is typed in: the status is read from what staff already
// record (lib/car-status.ts). Two sides (DESIGN.md): the cars to open at the
// left, the day to read in the grey rail at the right.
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
  const columns = "sm:grid-cols-[112px_minmax(0,1.6fr)_minmax(0,0.6fr)_168px_16px]";

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      {/* A board left open on a screen keeps up with the workshop. */}
      <AutoRefresh seconds={30} />
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">
          {formatWeekday(now, locale)} · {formatDate(now, locale)} · {tHome("allBranches")}
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-3 sm:gap-4">
        <Tile icon={CarFront} label={t("inWorkshop")} value={board.counts.inWorkshop} unit={t("cars")} />
        <Tile
          icon={Package}
          label={t("waitingParts")}
          value={board.counts.waitingParts}
          unit={t("cars")}
          warn={board.counts.waitingParts > 0}
        />
        <Tile icon={CircleCheck} label={t("doneToday")} value={board.counts.doneToday} unit={t("cars")} />
      </dl>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-card bg-card px-2 pt-5 pb-2 shadow-card">
          <SectionTitle
            icon={CarFront}
            title={t("inWorkshopTitle")}
            count={board.inWorkshop.length}
            hint={t("inWorkshopHint")}
            className="px-3 sm:px-4"
          />
          {board.inWorkshop.length === 0 ? (
            <p className="px-3 pt-2 pb-3 text-sm text-muted-foreground sm:px-4">{t("inWorkshopEmpty")}</p>
          ) : (
            <>
              <div aria-hidden className={`mt-3 hidden gap-4 border-b px-4 pb-2 text-[13px] text-faint sm:grid ${columns}`}>
                <span>{t("colPlate")}</span>
                <span>{t("colSymptom")}</span>
                <span>{t("colBranch")}</span>
                <span>{t("colStatus")}</span>
              </div>
              <ul className="divide-y max-sm:mt-2">
                {board.inWorkshop.map((visit) => (
                  <li key={visit.id}>
                    <Link
                      href={`/visits/${visit.id}`}
                      className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 rounded-[14px] px-3 py-3.5 hover:bg-muted sm:px-4 ${columns}`}
                    >
                      <span>
                        <PlateChip plate={visit.car.plate} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">{visit.symptom}</span>
                        <span className="block truncate text-[13px] text-muted-foreground tabular-nums">
                          {[
                            formatVisitNumber(visit.number),
                            t("workCount", { count: visit.workCount }),
                            visit.branchName,
                          ].map((fact, index) => (
                            // The Branch has its own column from 640px up.
                            <span key={index} className={index === 2 ? "sm:hidden" : undefined}>
                              {index > 0 && " · "}
                              {fact}
                            </span>
                          ))}
                        </span>
                      </span>
                      <span className="truncate text-sm text-muted-foreground max-sm:hidden">{visit.branchName}</span>
                      <span className="max-sm:col-start-2">
                        <CarStatusPill status={visit.status} days={visit.days} />
                      </span>
                      <ChevronRight className="size-4 text-faint max-sm:hidden" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* The day, to read (DESIGN.md, the Two Sides Rule): flat on a darker grey, no lift. */}
        <aside aria-label={t("aside")} className="min-w-0 rounded-card bg-foreground/[0.055] p-4">
          <RailSection
            icon={LogOut}
            title={t("leftTodayTitle")}
            trailing={`${board.leftToday.length} ${t("cars")}`}
          >
            {board.leftToday.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("leftTodayEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {board.leftToday.map((visit) => (
                  <li key={visit.id}>
                    <Link
                      href={`/visits/${visit.id}`}
                      className="flex items-center gap-3 rounded-[12px] bg-card px-3 py-2.5 hover:bg-card/70"
                    >
                      <PlateChip plate={visit.car.plate} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{tStatus(visit.status)}</span>
                        <span className="block truncate text-[13px] text-muted-foreground tabular-nums">
                          {formatTime(visit.closedAt)} · {visit.branchName}
                        </span>
                      </span>
                      <i
                        aria-hidden
                        className={`size-2.5 flex-none rounded-full ${visit.status === "DONE" ? "bg-ok" : "bg-faint"}`}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </RailSection>
        </aside>
      </div>
    </div>
  );
}

/** One figure the board exists to show (DESIGN.md, Cards). Rust only while cars are held up. */
function Tile({
  icon: Icon,
  label,
  value,
  unit,
  warn = false,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  unit: string;
  warn?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-card bg-card px-4 py-4 shadow-card sm:px-5">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden className="grid size-7 flex-none place-items-center rounded-full bg-primary-soft text-primary max-sm:hidden">
          <Icon className="size-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 truncate">{label}</span>
      </dt>
      <dd className="flex items-baseline gap-1.5">
        <span className={`text-[28px] leading-tight font-semibold tracking-[-0.02em] tabular-nums ${warn ? "text-warn" : ""}`}>
          {value}
        </span>
        <span className="text-sm text-muted-foreground">{unit}</span>
      </dd>
    </div>
  );
}
