import { CarFront, CircleCheck, ClipboardList, Wrench } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale, type Locale } from "@/i18n/config";
import { findCars, listCooperatives, listDrivers, SEARCH_LIMIT } from "@/lib/cars";
import { formatDate, formatTime, formatWeekday } from "@/lib/dates";
import { normalizePlate } from "@/lib/normalize";
import { can, homePath } from "@/lib/permissions";
import { requireSession, tenantDb, type AppSession } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { listOpenVisits, openVisitsOfCars } from "@/lib/visits";
import { AddCarForm } from "./add-car-form";
import { CarCard } from "./car-card";
import { PlateSearch } from "./plate-search";

// The signed-in home. What it shows depends on who is looking: the counter
// (Manager, Clerk) gets the plate box (issue 13) and the cars now in the
// workshop (issue 14), the repair area (Mechanic, Storekeeper) is still empty. Sales has no
// home here and goes to Appointments.
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const session = await requireSession();
  if (homePath(session.role) !== "/") redirect(homePath(session.role));

  const db = await tenantDb();
  const [workshop, branch, t, rawLocale] = await Promise.all([
    db.workshop.findUniqueOrThrow({
      where: { id: session.workshopId },
      select: { name: true },
    }),
    session.branchId
      ? db.branch.findUnique({ where: { id: session.branchId }, select: { name: true } })
      : null,
    getTranslations("home"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const today = new Date();
  const params = await searchParams;
  const typed = params.plate;
  const opened = typeof params.opened === "string" ? Number(params.opened) : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <section className="rounded-card bg-card px-6 py-5 shadow-card sm:px-8 sm:py-7">
        <p className="text-sm text-muted-foreground">
          {formatWeekday(today, locale)} · {formatDate(today, locale)}
        </p>
        <h1 className="mt-1 text-[32px] leading-[1.2] font-medium tracking-[-0.02em]">
          {t("greeting", { name: session.name })}
        </h1>
        <p className="mt-1 text-muted-foreground">
          {workshop.name} · {branch?.name ?? t("allBranches")}
        </p>
      </section>

      {can(session.role, "counter.view") ? (
        <Counter
          session={session}
          typed={typeof typed === "string" ? typed : ""}
          opened={opened}
          locale={locale}
        />
      ) : session.role === "STOREKEEPER" ? (
        <EmptyState
          icon={ClipboardList}
          title={t("storekeeperEmptyTitle")}
          body={t("storekeeperEmptyBody")}
        />
      ) : (
        <EmptyState icon={Wrench} title={t("mechanicEmptyTitle")} body={t("mechanicEmptyBody")} />
      )}
    </div>
  );
}

/** The plate box and what it found, or the cars now in the workshop. */
async function Counter({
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
  const db = await tenantDb();
  const [t, tVisits] = await Promise.all([getTranslations("cars"), getTranslations("visits")]);
  const plate = normalizePlate(typed);
  const canManage = can(session.role, "car.manage");
  const canOpen = can(session.role, "visit.open");

  // One after another: the local dev database mixes up simultaneous queries.
  const cars = plate ? await findCars(db, plate) : [];
  const exact = cars.some((car) => car.plate === plate);
  const cooperatives = plate && canManage && !exact ? await listCooperatives(db) : [];
  const drivers = cars.length > 0 && canManage ? await listDrivers(db) : [];
  // Whether each car is in a workshop now, at any Branch: see lib/visits.ts.
  const inWorkshop = await openVisitsOfCars(
    session.workshopId,
    cars.map((car) => car.id),
  );
  const openVisits = plate ? [] : await listOpenVisits(db);
  const now = new Date();

  return (
    <>
      {opened != null && !plate && (
        <p role="status" className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 font-medium text-ok">
          <CircleCheck className="size-5" aria-hidden />
          {tVisits("opened", { number: formatVisitNumber(opened) })}
        </p>
      )}
      <section className="rounded-card bg-card p-3 shadow-card">
        <PlateSearch initial={typed} />
      </section>

      {!plate ? (
        openVisits.length === 0 ? (
          <EmptyState icon={CarFront} title={tVisits("openEmptyTitle")} body={tVisits("openEmptyBody")} />
        ) : (
          <section className="rounded-card bg-card p-2 shadow-card">
            <h2 className="flex items-baseline gap-2 px-4 pt-3 pb-2 text-lg font-semibold">
              {tVisits("openList")}
              <span className="text-sm font-normal text-muted-foreground">
                {tVisits("openCount", { count: openVisits.length })}
              </span>
            </h2>
            <ul className="divide-y">
              {openVisits.map((visit) => {
                const today = formatDate(visit.openedAt, locale) === formatDate(now, locale);
                return (
                  <li key={visit.id}>
                    <Link
                      href={`/?plate=${encodeURIComponent(visit.car.plate)}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[16px] px-4 py-3 hover:bg-muted"
                    >
                      <PlateChip plate={visit.car.plate} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{visit.symptom}</span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {[
                            formatVisitNumber(visit.number),
                            visit.car.cooperative.name,
                            visit.chargedName,
                            session.branchId ? null : visit.branchName,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {today
                          ? tVisits("openedAt", { time: formatTime(visit.openedAt) })
                          : tVisits("openedOn", {
                              date: formatDate(visit.openedAt, locale, "short"),
                              time: formatTime(visit.openedAt),
                            })}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )
      ) : (
        <>
          {cars.length > 0 && (
            <p className="px-2 text-sm text-muted-foreground" role="status">
              {cars.length >= SEARCH_LIMIT ? t("tooMany", { count: SEARCH_LIMIT }) : t("resultCount", { count: cars.length })}
            </p>
          )}
          {cars.map((car) => (
            <CarCard
              key={car.id}
              car={car}
              drivers={drivers}
              locale={locale}
              canManage={canManage}
              canOpen={canOpen}
              openVisit={inWorkshop.get(car.id) ?? null}
            />
          ))}
          {!exact && (
            <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-5 shadow-card sm:px-6">
              <div>
                <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                  {cars.length === 0 ? t("notFoundTitle") : t("noExactMatch")}
                  <PlateChip plate={plate} />
                </h2>
                {canManage && <p className="mt-1 text-muted-foreground">{t("notFoundBody")}</p>}
              </div>
              {canManage && (
                // Keyed by the plate: the form keeps typed values across searches otherwise.
                <AddCarForm key={plate} plate={plate} cooperatives={cooperatives} />
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
