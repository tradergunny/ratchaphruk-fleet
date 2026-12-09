import {
  CalendarDays,
  CarFront,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  ListTodo,
  Plus,
  MessageCircle,
  ReceiptText,
  Wrench,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomTab, BottomTabs } from "@/components/blocks/bottom-tabs";
import { EmptyState } from "@/components/blocks/empty-state";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { isLocale, type Locale } from "@/i18n/config";
import { findCars, listCooperatives, listDrivers, SEARCH_LIMIT } from "@/lib/cars";
import { todaysAppointments } from "@/lib/appointments";
import { openVisitsWithStatus } from "@/lib/car-status";
import { counterSummary, type CounterSummary } from "@/lib/counter";
import { formatDate, formatTime, formatWeekday } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { normalizePlate } from "@/lib/normalize";
import { can, homePath } from "@/lib/permissions";
import { actorOf, requireSession, tenantDb, type AppSession } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { listOpenVisits, openVisitsOfCars } from "@/lib/visits";
import { countWork } from "@/lib/work";
import { myRequisitions, waitingRequisitions } from "@/lib/requisitions";
import { AutoRefresh } from "@/components/blocks/auto-refresh";
import { RequisitionCard } from "./requisitions/requisition-card";
import { AddCarForm } from "./add-car-form";
import { StateBadge } from "./appointments/appointment-row";
import { CarCard } from "./car-card";
import { PlateSearch } from "./plate-search";
import taxi from "./taxi.svg";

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

  const where = `${formatWeekday(today, locale)} · ${formatDate(today, locale)} · ${branch?.name ?? t("allBranches")}`;

  // The counter leads with the plate box (DESIGN.md); the Tablet homes keep
  // one column.
  if (can(session.role, "counter.view")) {
    return (
      <Counter
        session={session}
        typed={typeof typed === "string" ? typed : ""}
        opened={opened}
        locale={locale}
        where={where}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      {/* Who and where, as one quiet line on the ground: the screen's weight
          goes to the work (DESIGN.md, One Job Per Tablet Screen). */}
      <div className="flex flex-wrap items-baseline gap-x-3 px-2 text-sm text-[#55565c]">
        <h1 className="text-base font-semibold text-foreground">{t("greeting", { name: session.name })}</h1>
        <span>
          {workshop.name} · {branch?.name ?? t("allBranches")}
        </span>
        <span className="ml-auto">
          {formatWeekday(today, locale)} · {formatDate(today, locale)}
        </span>
      </div>

      {session.role === "STOREKEEPER" ? (
        <PartsRoom />
      ) : (
        <Workfloor
          session={session}
          locale={locale}
          sent={params.sent === "1"}
          // A requisition just sent lands on its own list.
          tab={params.tab === "parts" || params.sent === "1" ? "parts" : "cars"}
        />
      )}
    </div>
  );
}

/**
 * The counter. The plate box and the taxi lead, across the page. Under them,
 * two sides (DESIGN.md, the Two Sides Rule): at the left the cars to act on,
 * in white cards (found by plate, in the workshop, booked for today); at the
 * right a flat rail to read (what waits, what closed today, the latest Repair
 * Bills). Below 1024px the rail drops under the cards.
 */
async function Counter({
  session,
  typed,
  opened,
  locale,
  where,
}: {
  session: AppSession;
  typed: string;
  /** The number of the Visit just opened, to confirm it. */
  opened: number | null;
  locale: Locale;
  /** The day and the Branch, as one quiet line. */
  where: string;
}) {
  const db = await tenantDb();
  const [t, tVisits, tHome, tAppointments] = await Promise.all([
    getTranslations("cars"),
    getTranslations("visits"),
    getTranslations("home"),
    getTranslations("appointments"),
  ]);
  const plate = normalizePlate(typed);
  const canManage = can(session.role, "car.manage");
  const canOpen = can(session.role, "visit.open");
  const allBranches = !session.branchId;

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
  // Each with its status (lib/car-status.ts): the fleet's owner asked to see it.
  const openVisits = plate ? [] : await openVisitsWithStatus(db);
  // Today's Appointments at this Branch (a Manager: every Branch), issue 29.
  const appointments = plate ? [] : await todaysAppointments(db);
  const summary = await counterSummary(actorOf(session));
  const now = new Date();
  // The table's columns: the Branch only for someone who sees every Branch.
  const columns = allBranches
    ? "sm:grid-cols-[112px_minmax(0,1.6fr)_76px_minmax(0,0.7fr)_152px_132px_16px]"
    : "sm:grid-cols-[112px_minmax(0,1.6fr)_76px_152px_132px_16px]";

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      {opened != null && !plate && (
        <p role="status" className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 font-medium text-ok">
          <CircleCheck className="size-5" aria-hidden />
          {tVisits("opened", { number: formatVisitNumber(opened) })}
        </p>
      )}

      <section
        className={`grid items-center gap-x-8 gap-y-3 rounded-card bg-card px-5 py-5 shadow-card sm:px-10 sm:py-8 ${
          plate ? "" : "sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]"
        }`}
      >
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{where}</p>
          <h1 className="mt-1 mb-4 text-[28px] leading-[1.15] font-medium tracking-[-0.025em] text-balance sm:mb-5 sm:text-4xl">
            {tHome("whichCar")}
          </h1>
          <PlateSearch initial={typed} />
        </div>
        {!plate && <Image src={taxi} alt="" priority className="mx-auto h-auto w-full max-w-[440px]" />}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {plate && (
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
                  searched={typed.trim()}
                />
              ))}
              {cars.length === 0 ? (
                <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-5 shadow-card sm:px-6">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                      {t("notFoundTitle")}
                      <PlateChip plate={plate} />
                    </h2>
                    {canManage && <p className="mt-1 text-muted-foreground">{t("notFoundBody")}</p>}
                  </div>
                  {canManage && (
                    // Keyed by the plate: the form keeps typed values across searches otherwise.
                    <AddCarForm key={plate} plate={plate} cooperatives={cooperatives} />
                  )}
                </section>
              ) : (
                // A car was found, so adding another is one quiet line: the
                // form is rarely the next step, and opens when asked for.
                !exact &&
                canManage && (
                  <details className="group/add px-2 open:rounded-card open:bg-card open:px-5 open:py-5 open:shadow-card sm:open:px-6">
                    <summary className="flex min-h-11 w-fit cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                      {t("notThisCar")}
                      <span className="flex items-center gap-2 font-medium text-primary group-hover/add:underline">
                        <Plus className="size-4" aria-hidden />
                        {t.rich("addAsNew", { plate: () => <PlateChip plate={plate} /> })}
                      </span>
                    </summary>
                    <div className="mt-3 flex flex-col gap-3">
                      <p className="text-muted-foreground">{t("notFoundBody")}</p>
                      <AddCarForm key={plate} plate={plate} cooperatives={cooperatives} />
                    </div>
                  </details>
                )
              )}
            </>
          )}

          {/* While a plate is typed the lists step aside: the cars found are the page. */}
          {!plate && (
            <>
            <section className="rounded-card bg-card px-2 pt-5 pb-2 shadow-card">
              <SectionTitle
                icon={CarFront}
                title={tVisits("openList")}
                count={openVisits.length}
                className="px-3 sm:px-4"
              />
              {openVisits.length === 0 ? (
                <p className="px-3 pt-2 pb-3 text-sm text-muted-foreground sm:px-4">{tVisits("openEmptyBody")}</p>
              ) : (
                <>
                  <div
                    aria-hidden
                    className={`mt-3 hidden gap-4 border-b px-4 pb-2 text-[13px] text-faint sm:grid ${columns}`}
                  >
                    <span>{t("plate")}</span>
                    <span>{tVisits("symptom")}</span>
                    <span>{tVisits("colNumber")}</span>
                    {allBranches && <span>{tVisits("branch")}</span>}
                    <span>{tVisits("colStatus")}</span>
                    <span>{tVisits("colOpened")}</span>
                  </div>
                  <ul className="divide-y max-sm:mt-2">
                    {openVisits.map((visit) => {
                      const today = formatDate(visit.openedAt, locale) === formatDate(now, locale);
                      const since = today
                        ? formatTime(visit.openedAt)
                        : `${formatDate(visit.openedAt, locale, "short")} ${formatTime(visit.openedAt)}`;
                      return (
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
                              <span className="block text-[13px] text-muted-foreground tabular-nums sm:hidden">
                                {[formatVisitNumber(visit.number), allBranches ? visit.branchName : null, since]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <span className="text-sm text-muted-foreground tabular-nums max-sm:hidden">
                              {formatVisitNumber(visit.number)}
                            </span>
                            {allBranches && (
                              <span className="truncate text-sm text-muted-foreground max-sm:hidden">{visit.branchName}</span>
                            )}
                            <span className="max-sm:col-start-2">
                              <CarStatusPill status={visit.status} days={visit.days} />
                            </span>
                            <span className="text-sm text-muted-foreground tabular-nums max-sm:hidden">{since}</span>
                            <ChevronRight className="size-4 text-faint max-sm:hidden" aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            <section className="rounded-card bg-card px-2 pt-5 pb-2 shadow-card">
              <SectionTitle icon={CalendarDays} title={tAppointments("today")} count={appointments.length} className="px-3 sm:px-4">
                <Link
                  href="/appointments"
                  className="flex min-h-9 items-center text-[13.5px] font-medium text-primary-lo hover:underline"
                >
                  {tAppointments("seeAll")}
                </Link>
              </SectionTitle>
              {appointments.length === 0 ? (
                <p className="px-3 pt-2 pb-3 text-sm text-muted-foreground sm:px-4">{tAppointments("todayEmpty")}</p>
              ) : (
                <ul className="mt-2 divide-y">
                  {appointments.map((a) => (
                    <li key={a.id}>
                      <Link
                        href={`/?plate=${encodeURIComponent(a.car.plate)}`}
                        className="flex items-center gap-x-4 rounded-[14px] px-3 py-3.5 hover:bg-muted sm:px-4"
                      >
                        <span className="sm:w-[112px] sm:flex-none">
                          <PlateChip plate={a.car.plate} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{a.work}</span>
                          <span className="block truncate text-[13px] text-muted-foreground sm:hidden">
                            {[tAppointments(`halves.${a.half}`), allBranches ? a.branchName : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="text-sm text-muted-foreground max-sm:hidden">
                          {[tAppointments(`halves.${a.half}`), allBranches ? a.branchName : null].filter(Boolean).join(" · ")}
                        </span>
                        <StateBadge state={a.state} />
                        <ChevronRight className="size-4 flex-none text-faint max-sm:hidden" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            </>
          )}
        </div>

        {/* The day, to read (DESIGN.md, the Two Sides Rule): flat on a darker grey, no lift. */}
        <aside
          aria-label={tHome("summaryAside")}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-card bg-foreground/[0.055] p-4 md:max-lg:grid-cols-2 md:max-lg:gap-x-6"
        >
          <div className="flex min-w-0 flex-col gap-4">
            <RailSection icon={ListTodo} title={tHome("todo")}>
              <div className="flex flex-col gap-2">
                <TodoRow href="/requisitions" count={summary.requisitions} label={tHome("todoRequisitions")}>
                  <ClipboardList className="size-[18px] flex-none" aria-hidden />
                </TodoRow>
                {can(session.role, "appointment.make") && (
                  <TodoRow href="/appointments" count={summary.requests} label={tHome("todoRequests")}>
                    <MessageCircle className="size-[18px] flex-none" aria-hidden />
                  </TodoRow>
                )}
              </div>
            </RailSection>
            <ClosedToday summary={summary} />
          </div>
          <div className="min-w-0 border-t border-foreground/10 pt-4 md:max-lg:border-t-0 md:max-lg:pt-0">
            <LatestBills summary={summary} />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** In the rail: what closed today of the cars handled, as one line and a bar. */
async function ClosedToday({ summary }: { summary: CounterSummary }) {
  const t = await getTranslations("home");
  const handled = summary.closedToday + summary.inWorkshop;
  // A bar of at most 24 pieces: beyond that each piece stands for several cars.
  const pieces = Math.min(handled, 24);
  const filled = handled === 0 ? 0 : Math.round((summary.closedToday / handled) * pieces);
  return (
    <RailSection
      icon={CircleCheck}
      title={t("closedToday")}
      trailing={t("closedOf", { closed: summary.closedToday, total: handled })}
    >
      <div className="flex gap-[3px]" aria-hidden>
        {Array.from({ length: Math.max(pieces, 1) }, (_, index) => (
          <i
            key={index}
            className={`h-2.5 flex-1 rounded-[3px] ${index < filled ? "bg-linear-to-b from-primary-hi to-primary" : "bg-foreground/10"}`}
          />
        ))}
      </div>
    </RailSection>
  );
}

/** In the rail: the latest Repair Bills, each opening its Visit. */
async function LatestBills({ summary }: { summary: CounterSummary }) {
  const t = await getTranslations("home");
  return (
    <RailSection icon={ReceiptText} title={t("latestBills")}>
      {summary.latestBills.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noBills")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {summary.latestBills.map((bill) => (
            <li key={bill.id}>
              <Link
                href={`/visits/${bill.id}`}
                className="flex items-center gap-3 rounded-[12px] bg-card px-3 py-2.5 hover:bg-card/70"
              >
                <PlateChip plate={bill.plate} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {bill.moreWork > 0
                      ? t("workAndMore", { title: bill.firstWork, count: bill.moreWork })
                      : bill.firstWork || formatVisitNumber(bill.number)}
                  </span>
                  <span className="block text-[13px] text-muted-foreground tabular-nums">{formatTime(bill.closedAt)}</span>
                </span>
                <span className="font-semibold tabular-nums">{formatBaht(bill.owedSatang)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </RailSection>
  );
}

/** One thing waiting on the counter: rust while there is any, quiet at zero. */
function TodoRow({ href, count, label, children }: { href: string; count: number; label: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-[12px] bg-card px-3 py-2.5 text-sm font-medium hover:bg-card/70 ${
        count > 0 ? "text-warn" : "text-muted-foreground"
      }`}
    >
      {children}
      <span className="min-w-0 flex-1">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{count}</span>
    </Link>
  );
}

/**
 * The Mechanic's home on the Tablet: the cars in their Branch now, to record
 * work on (issue 15), and their own Parts Requisitions (issue 17).
 */
async function Workfloor({
  session,
  locale,
  sent,
  tab,
}: {
  session: AppSession;
  locale: Locale;
  sent: boolean;
  /** One job per screen: the cars to work on, or the parts asked for. */
  tab: "cars" | "parts";
}) {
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
  const waiting = mine.filter((requisition) => requisition.status === "WAITING").length;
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
      {tab === "cars" ? (
        visits.length === 0 ? (
          <EmptyState icon={Wrench} title={tHome("mechanicEmptyTitle")} body={tHome("mechanicEmptyBody")} />
        ) : (
          <OpenVisitList
            icon={CarFront}
            title={t("mechanicTitle")}
            hint={t("mechanicHint")}
            visits={visits}
            locale={locale}
            workCounts={counts}
            large
          />
        )
      ) : (
        <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card">
          <SectionTitle
            icon={ClipboardList}
            title={tReq("mine")}
            count={mine.length}
            hint={tReq("mineHint")}
            className="border-b px-1 pb-3"
          />
          {mine.length === 0 ? (
            <p className="px-1 text-muted-foreground">{tReq("mineEmpty")}</p>
          ) : (
            <ul className="divide-y">
              {mine.map((requisition) => (
                <li key={requisition.id}>
                  <RequisitionCard requisition={requisition} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <BottomTabs label={tHome("tabsLabel")} columns={2}>
        <BottomTab href="/" active={tab === "cars"} icon={CarFront} label={tHome("tabCars")} count={visits.length} />
        <BottomTab
          href="/?tab=parts"
          active={tab === "parts"}
          icon={ClipboardList}
          label={tHome("tabParts")}
          count={waiting}
          waiting
        />
      </BottomTabs>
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
          <SectionTitle
            icon={ClipboardList}
            title={t("queue")}
            count={waiting.length}
            hint={t("queueHint")}
            className="border-b px-1 pb-3"
          />
          <ul className="divide-y">
            {waiting.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard requisition={requisition} showWho />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

type OpenVisit = Awaited<ReturnType<typeof listOpenVisits>>[number];

/** Cars in the workshop now, each opening its Visit. */
async function OpenVisitList({
  icon,
  title,
  hint,
  visits,
  locale,
  showCharged = false,
  showBranch = false,
  workCounts,
  large = false,
}: {
  /** On a Tablet home the list is the whole screen: it gets the page's title, with its icon. */
  icon?: typeof CarFront;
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
      {icon ? (
        <SectionTitle icon={icon} title={title} hint={hint} className="mx-2 mb-1 border-b px-1 pt-2 pb-3">
          <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">
            {tVisits("openCount", { count: visits.length })}
          </span>
        </SectionTitle>
      ) : (
        <h2 className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-2 text-lg font-semibold">
          {title}
          <span className="text-sm font-normal text-muted-foreground">
            {tVisits("openCount", { count: visits.length })}
          </span>
          {hint && <span className="basis-full text-sm font-normal text-muted-foreground">{hint}</span>}
        </h2>
      )}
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
