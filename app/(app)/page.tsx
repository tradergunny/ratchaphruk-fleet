import { CircleCheck, ClipboardList, MessageCircle, Wrench } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale, type Locale } from "@/i18n/config";
import { findCars, listCooperatives, listDrivers, SEARCH_LIMIT } from "@/lib/cars";
import { todaysAppointments } from "@/lib/appointments";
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

  // The counter is the mockup's three columns (DESIGN.md); the Tablet homes
  // keep one column.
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

      {session.role === "STOREKEEPER" ? (
        <PartsRoom />
      ) : (
        <Workfloor session={session} locale={locale} sent={params.sent === "1"} />
      )}
    </div>
  );
}

/**
 * The counter, after the mockup (DESIGN.md): today's Appointments and the
 * cars in the workshop on the left, the plate box and what it finds in the
 * middle, and what waits on the counter on the right. On a narrow screen the
 * plate box comes first, then the lists, then the cards.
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
  const openVisits = await listOpenVisits(db);
  // Today's Appointments at this Branch (a Manager: every Branch), issue 29.
  const appointments = await todaysAppointments(db);
  const summary = await counterSummary(actorOf(session));
  const now = new Date();

  return (
    <div className="grid w-full flex-1 content-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-3 lg:order-2">
        {opened != null && !plate && (
          <p role="status" className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 font-medium text-ok">
            <CircleCheck className="size-5" aria-hidden />
            {tVisits("opened", { number: formatVisitNumber(opened) })}
          </p>
        )}
        <section className="rounded-card bg-card px-5 py-5 shadow-card sm:px-7 sm:py-6">
          <PlateSearch initial={typed} />
          {!plate && (
            <div className="pt-3 pb-1 text-center">
              <Image src={taxi} alt="" priority className="mx-auto h-auto w-full max-w-[360px]" />
              <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{tHome("whichCar")}</h1>
            </div>
          )}
        </section>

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
      </div>

      <aside
        aria-label={tHome("todayAside")}
        className="flex min-w-0 flex-col gap-3.5 self-start rounded-card bg-card p-5 shadow-card lg:order-1 lg:w-full"
      >
        <p className="text-[13px] text-muted-foreground">{where}</p>
        <RailTitle title={tAppointments("today")} count={tVisits("openCount", { count: appointments.length })}>
          <Link href="/appointments" className="-my-2.5 inline-block py-2.5 text-[13.5px] font-medium text-primary-lo hover:underline">
            {tAppointments("seeAll")}
          </Link>
        </RailTitle>
        {appointments.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{tAppointments("todayEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {appointments.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/?plate=${encodeURIComponent(a.car.plate)}`}
                  className="block rounded-[18px] bg-muted px-3.5 pt-2.5 pb-3 hover:bg-[#ececee]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <PlateChip plate={a.car.plate} />
                    <StateBadge state={a.state} />
                  </span>
                  <span className="mt-1.5 block text-[13px] leading-normal text-muted-foreground">
                    {[tAppointments(`halves.${a.half}`), a.work, allBranches ? a.branchName : null].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <RailTitle title={tVisits("openList")} count={tVisits("openCount", { count: openVisits.length })} />
        {openVisits.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{tVisits("openEmptyBody")}</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {openVisits.map((visit) => {
              const today = formatDate(visit.openedAt, locale) === formatDate(now, locale);
              return (
                <li key={visit.id}>
                  <Link
                    href={`/visits/${visit.id}`}
                    className="flex items-center gap-3 rounded-[18px] bg-muted px-3.5 py-[11px] hover:bg-[#ececee]"
                  >
                    <PlateChip plate={visit.car.plate} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{visit.symptom}</span>
                      <span className="block truncate text-[13px] text-muted-foreground">
                        {[
                          formatVisitNumber(visit.number),
                          allBranches ? visit.branchName : null,
                          today
                            ? tVisits("openedAt", { time: formatTime(visit.openedAt) })
                            : tVisits("openedOn", {
                                date: formatDate(visit.openedAt, locale, "short"),
                                time: formatTime(visit.openedAt),
                              }),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <CounterRail summary={summary} showRequests={can(session.role, "appointment.make")} />
    </div>
  );
}

function RailTitle({ title, count, children }: { title: string; count: string; children?: React.ReactNode }) {
  return (
    <h2 className="flex flex-wrap items-baseline gap-x-1.5 text-lg leading-[1.3] font-semibold">
      {title}
      <span className="text-sm font-normal text-muted-foreground">{count}</span>
      {children && <span className="ml-auto font-normal">{children}</span>}
    </h2>
  );
}

/** The counter's right-hand cards: what waits, what closed today, the latest Repair Bills. */
async function CounterRail({ summary, showRequests }: { summary: CounterSummary; showRequests: boolean }) {
  const t = await getTranslations("home");
  const handled = summary.closedToday + summary.inWorkshop;
  // A bar of at most 24 pieces: beyond that each piece stands for several cars.
  const pieces = Math.min(handled, 24);
  const filled = handled === 0 ? 0 : Math.round((summary.closedToday / handled) * pieces);
  return (
    <aside
      aria-label={t("summaryAside")}
      className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:order-3 lg:col-span-2 lg:grid-cols-3 xl:col-span-1 xl:grid-cols-1"
    >
      <section className="rounded-card bg-card p-5 shadow-card">
        <h2 className="text-[15px] font-medium">{t("todo")}</h2>
        {showRequests && (
          <TodoRow href="/appointments" count={summary.requests} label={t("todoRequests")}>
            <MessageCircle className="size-[18px] flex-none" aria-hidden />
          </TodoRow>
        )}
        <TodoRow href="/requisitions" count={summary.requisitions} label={t("todoRequisitions")}>
          <ClipboardList className="size-[18px] flex-none" aria-hidden />
        </TodoRow>
      </section>

      <section className="rounded-card bg-card p-5 shadow-card">
        <h2 className="text-[15px] font-medium">{t("closedToday")}</h2>
        <p className="mt-1.5 text-[28px] leading-[1.2] font-semibold tracking-[-0.02em] tabular-nums">
          {summary.closedToday}{" "}
          <span className="text-[13px] font-normal tracking-normal text-muted-foreground">
            {t("stillIn", { count: summary.inWorkshop })}
          </span>
        </p>
        {pieces > 0 && (
          <div className="mt-2.5 flex gap-[3px]" aria-hidden>
            {Array.from({ length: pieces }, (_, index) => (
              <i
                key={index}
                className={`h-7 flex-1 rounded-[3px] ${index < filled ? "bg-linear-to-b from-primary-hi to-primary" : "bg-[#ececee]"}`}
              />
            ))}
          </div>
        )}
      </section>

      <section className="rounded-card bg-card p-5 shadow-card">
        <h2 className="text-[15px] font-medium">{t("latestBills")}</h2>
        {summary.latestBills.length === 0 ? (
          <p className="pt-2 text-[13px] text-muted-foreground">{t("noBills")}</p>
        ) : (
          <ul className="divide-y">
            {summary.latestBills.map((bill) => (
              <li key={bill.id}>
                <Link href={`/visits/${bill.id}`} className="group block py-[11px]">
                  <span className="block font-medium group-hover:text-primary-lo">
                    {bill.moreWork > 0
                      ? t("workAndMore", { title: bill.firstWork, count: bill.moreWork })
                      : bill.firstWork || formatVisitNumber(bill.number)}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground tabular-nums">
                    <PlateChip plate={bill.plate} />
                    {formatTime(bill.closedAt)} · {formatBaht(bill.owedSatang)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

/** One thing waiting on the counter: rust while there is any, quiet at zero. */
function TodoRow({ href, count, label, children }: { href: string; count: number; label: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`mt-2 flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-medium ${
        count > 0 ? "bg-warn/10 text-warn hover:bg-warn/15" : "bg-muted text-muted-foreground hover:bg-[#ececee]"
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
