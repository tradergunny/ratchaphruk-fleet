import { CalendarDays, CarFront, CircleCheck, ClipboardList, MessageCircle, Wrench } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale, type Locale } from "@/i18n/config";
import { findCars, listCooperatives, listDrivers, SEARCH_LIMIT } from "@/lib/cars";
import { countPendingRequests } from "@/lib/appointment-requests";
import { todaysAppointments } from "@/lib/appointments";
import { formatDate, formatTime, formatWeekday } from "@/lib/dates";
import { normalizePlate } from "@/lib/normalize";
import { can, homePath } from "@/lib/permissions";
import { requireSession, tenantDb, type AppSession } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { listOpenVisits, openVisitsOfCars } from "@/lib/visits";
import { countWork } from "@/lib/work";
import { myRequisitions, waitingRequisitions } from "@/lib/requisitions";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { RequisitionCard } from "./requisitions/requisition-card";
import { AddCarForm } from "./add-car-form";
import { AppointmentRow } from "./appointments/appointment-row";
import { CarCard } from "./car-card";
import { PlateSearch } from "./plate-search";

// The signed-in home. What it shows depends on who is looking: the counter
// (Manager, Clerk) gets the plate box (issue 13) and the cars now in the
// workshop (issue 14); the Mechanic gets the cars in their Branch, to record
// work on (issue 15); the Storekeeper's is still empty. Sales has no home
// here and goes to Appointments.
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
        <PartsRoom />
      ) : (
        <Workfloor session={session} locale={locale} sent={params.sent === "1"} />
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
  // Today's Appointments at this Branch (a Manager: every Branch), issue 29.
  const appointments = plate ? [] : await todaysAppointments(db);
  // Drivers' own requests from LINE waiting for this Branch, issue 30.
  const requests = plate || !can(session.role, "appointment.make") ? 0 : await countPendingRequests(db);
  const tAppointments = await getTranslations("appointments");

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

      {!plate && (
        <section className="rounded-card bg-card p-2 shadow-card">
          <h2 className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-1 text-lg font-semibold">
            <CalendarDays className="size-5 self-center text-muted-foreground" aria-hidden />
            {tAppointments("today")}
            <span className="text-sm font-normal text-muted-foreground">({appointments.length})</span>
            <Link href="/appointments" className="ml-auto text-sm font-medium text-primary hover:underline">
              {tAppointments("seeAll")}
            </Link>
          </h2>
          {requests > 0 && (
            <Link
              href="/appointments"
              className="mx-2 my-1 flex items-center gap-2 rounded-[12px] bg-warn/10 px-3 py-2 font-medium text-warn hover:bg-warn/15"
            >
              <MessageCircle className="size-5 flex-none" aria-hidden />
              {tAppointments("requests.waiting", { count: requests })}
              <span className="ml-auto text-sm">{tAppointments("requests.open")}</span>
            </Link>
          )}
          {appointments.length === 0 ? (
            <p className="px-4 pb-3 text-muted-foreground">{tAppointments("todayEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {appointments.map((a) => (
                <AppointmentRow key={a.id} appointment={a} locale={locale} showBranch={!session.branchId} />
              ))}
            </ul>
          )}
        </section>
      )}

      {!plate ? (
        openVisits.length === 0 ? (
          <EmptyState icon={CarFront} title={tVisits("openEmptyTitle")} body={tVisits("openEmptyBody")} />
        ) : (
          <OpenVisitList
            title={tVisits("openList")}
            visits={openVisits}
            locale={locale}
            showCharged
            showBranch={!session.branchId}
          />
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
              canLink={can(session.role, "line.link")}
              openVisit={inWorkshop.get(car.id) ?? null}
              // Its page is in reach only at the Visit's own Branch (lib/access.ts).
              visitInReach={!session.branchId || inWorkshop.get(car.id)?.branchId === session.branchId}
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

/**
 * The Mechanic's home on the Tablet: the cars in their Branch now, to record
 * work on (issue 15), and their own Parts Requisitions (issue 17).
 */
async function Workfloor({ session, locale, sent }: { session: AppSession; locale: Locale; sent: boolean }) {
  const db = await tenantDb();
  const [t, tHome, tReq] = await Promise.all([
    getTranslations("work"),
    getTranslations("home"),
    getTranslations("req"),
  ]);
  // One after another: the local dev database mixes up simultaneous queries.
  const visits = await listOpenVisits(db);
  const counts = await countWork(
    db,
    visits.map((visit) => visit.id),
  );
  const mine = await myRequisitions(db, session.staffId);
  return (
    <>
      {/* Where each requisition stands changes in the parts room. */}
      <AutoRefresh />
      {sent && (
        <p role="status" className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 text-lg font-medium text-ok">
          <CircleCheck className="size-5" aria-hidden />
          {tReq("sent")}
        </p>
      )}
      <Link
        href="/requisitions/new"
        className="flex h-16 items-center justify-center gap-2 rounded-card fill-primary text-lg font-medium shadow-card hover:brightness-105"
      >
        <ClipboardList className="size-6" aria-hidden />
        {tReq("new")}
      </Link>
      {visits.length === 0 ? (
        <EmptyState icon={Wrench} title={tHome("mechanicEmptyTitle")} body={tHome("mechanicEmptyBody")} />
      ) : (
        <OpenVisitList
          title={t("mechanicTitle")}
          hint={t("mechanicHint")}
          visits={visits}
          locale={locale}
          workCounts={counts}
          large
        />
      )}
      <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card">
        <h2 className="text-lg font-semibold">{tReq("mine")}</h2>
        {mine.length === 0 ? (
          <p className="text-muted-foreground">{tReq("mineEmpty")}</p>
        ) : (
          mine.map((requisition) => <RequisitionCard key={requisition.id} requisition={requisition} />)
        )}
      </section>
    </>
  );
}

/** The Storekeeper's home on the parts-room Tablet: requisitions waiting, as they arrive. */
async function PartsRoom() {
  const db = await tenantDb();
  const [t, tHome] = await Promise.all([getTranslations("req"), getTranslations("home")]);
  const waiting = await waitingRequisitions(db);
  return (
    <>
      {/* A Mechanic's requisition shows here within seconds, without reloading. */}
      <AutoRefresh />
      {waiting.length === 0 ? (
        <EmptyState icon={ClipboardList} title={tHome("storekeeperEmptyTitle")} body={tHome("storekeeperEmptyBody")} />
      ) : (
        <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card">
          <h2 className="text-lg font-semibold">
            {t("queue")} <span className="text-sm font-normal text-muted-foreground">({waiting.length})</span>
          </h2>
          <p className="text-sm text-muted-foreground">{t("queueHint")}</p>
          {waiting.map((requisition) => (
            <RequisitionCard key={requisition.id} requisition={requisition} showWho />
          ))}
        </section>
      )}
    </>
  );
}

type OpenVisit = Awaited<ReturnType<typeof listOpenVisits>>[number];

/** Cars in the workshop now, each opening its Visit. */
async function OpenVisitList({
  title,
  hint,
  visits,
  locale,
  showCharged = false,
  showBranch = false,
  workCounts,
  large = false,
}: {
  title: string;
  hint?: string;
  visits: OpenVisit[];
  locale: Locale;
  /** Who the Visit charges: for the counter only. */
  showCharged?: boolean;
  showBranch?: boolean;
  workCounts?: Map<string, number>;
  /** Tablet-sized rows. */
  large?: boolean;
}) {
  const [tVisits, tWork] = await Promise.all([getTranslations("visits"), getTranslations("work")]);
  const now = new Date();
  return (
    <section className="rounded-card bg-card p-2 shadow-card">
      <h2 className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-2 text-lg font-semibold">
        {title}
        <span className="text-sm font-normal text-muted-foreground">
          {tVisits("openCount", { count: visits.length })}
        </span>
        {hint && <span className="basis-full text-sm font-normal text-muted-foreground">{hint}</span>}
      </h2>
      <ul className="divide-y">
        {visits.map((visit) => {
          const today = formatDate(visit.openedAt, locale) === formatDate(now, locale);
          const count = workCounts?.get(visit.id) ?? 0;
          return (
            <li key={visit.id}>
              <Link
                href={`/visits/${visit.id}`}
                className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[16px] px-4 hover:bg-muted ${large ? "min-h-20 py-4" : "py-3"}`}
              >
                <PlateChip plate={visit.car.plate} size={large ? "xl" : "md"} />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-medium ${large ? "text-lg" : ""}`}>{visit.symptom}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[
                      formatVisitNumber(visit.number),
                      visit.car.cooperative.name,
                      showCharged ? visit.chargedName : null,
                      showBranch ? visit.branchName : null,
                      workCounts ? tWork("workCount", { count }) : null,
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
  );
}
