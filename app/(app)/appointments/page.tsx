import { CalendarDays, CalendarPlus, ChevronRight, CircleCheck, Droplet, MessageCircle, PhoneCall } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SectionTitle } from "@/components/blocks/section-title";
import { EmptyState } from "@/components/blocks/empty-state";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { addDaysInput, formatDate, formatWeekday, parseDateInput, toDateInput, todayInput } from "@/lib/dates";
import { pendingRequests } from "@/lib/appointment-requests";
import { appointmentsOfCars, openAppointments } from "@/lib/appointments";
import { findCars, SEARCH_LIMIT } from "@/lib/cars";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { requirePermission, tenantDb } from "@/lib/session";
import { listRepairTypes } from "@/lib/work";
import { PlateSearch } from "../plate-search";
import { AppointmentRow, StateBadge, whenLabel, type ListedAppointment } from "./appointment-row";
import { MonthCalendar, type DayLoad } from "./month-calendar";
import { RequestRow } from "./request-row";

// Appointments (issue 29): the one screen Sales has (decision 29), and the
// counter's list of Appointments to phone, rebook or wait for. A car is found
// by its plate, to book it in or to link its people's LINE (issue 28). A
// driver's own requests from LINE wait on top, for this Branch (issue 30).

const REQUEST_DONE = [
  "confirmedLine",
  "confirmedPhone",
  "offeredLine",
  "offeredPhone",
  "closedLine",
  "closedPhone",
] as const;
export default async function AppointmentsPage({ searchParams }: PageProps<"/appointments">) {
  const session = await requirePermission("appointments.view");
  const [t, tLine, tCars, tOil, rawLocale] = await Promise.all([
    getTranslations("appointments"),
    getTranslations("lineLink"),
    getTranslations("cars"),
    getTranslations("oilChange"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const params = await searchParams;
  const typed = typeof params.plate === "string" ? params.plate : "";
  const made = params.made === "line" ? "madeLine" : params.made === "phone" ? "madePhone" : null;
  const plate = normalizePlate(typed);
  const requestDone = REQUEST_DONE.find((key) => key === params.request) ?? null;
  const canMake = can(session.role, "appointment.make");
  const canLink = can(session.role, "line.link");
  const db = await tenantDb();

  // One after another: the local dev database mixes up simultaneous queries.
  const open = await openAppointments(db);
  const requests = canMake ? await pendingRequests(db) : [];
  const repairTypes = requests.length > 0 ? await listRepairTypes(db) : [];
  const followUp = open.filter((a) => a.state === "waiting" || a.state === "missed");
  const cars = plate ? await findCars(db, plate) : [];
  const booked = await appointmentsOfCars(
    db,
    cars.map((car) => car.id),
  );
  const showBranch = !session.branchId;
  const bookedWhen = new Map<string, string>();
  for (const [carId, a] of booked) bookedWhen.set(carId, await whenLabel(a.day, a.half, locale));

  // Each day's Appointments under the day itself, earliest first, and what
  // the calendar shows for it.
  const today = todayInput();
  const tomorrow = addDaysInput(today, 1);
  const byDay = new Map<string, ListedAppointment[]>();
  for (const a of open) {
    const key = toDateInput(a.day);
    byDay.set(key, [...(byDay.get(key) ?? []), a]);
  }
  const load = new Map<string, DayLoad>();
  for (const [key, list] of byDay) {
    load.set(key, { cars: list.length, followUp: list.filter((a) => a.state !== "confirmed").length });
  }
  const followUpWhen = new Map<string, string>();
  for (const a of followUp) followUpWhen.set(a.id, await whenLabel(a.day, a.half, locale));

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      {made && (
        <p role="status" className="flex items-center gap-2 rounded-card bg-ok/10 px-5 py-3 font-medium text-ok">
          <CircleCheck className="size-5 flex-none" aria-hidden />
          {t(made)}
        </p>
      )}

      {requestDone && (
        <p
          role="status"
          className={`flex items-center gap-2 rounded-card px-5 py-3 font-medium ${requestDone.endsWith("Line") ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn"}`}
        >
          <CircleCheck className="size-5 flex-none" aria-hidden />
          {t(`requests.${requestDone}`)}
        </p>
      )}

      <section className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-6 rounded-card bg-card px-5 py-5 shadow-card sm:px-10 sm:py-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="mb-1 text-[28px] leading-[1.15] font-medium tracking-[-0.025em] sm:mb-2 sm:text-4xl">{t("title")}</h1>
          {(canMake || canLink) && (
            <>
              <PlateSearch initial={typed} path="/appointments" />
              <p className="px-1 text-sm text-muted-foreground" role={plate ? "status" : undefined}>
                {!plate
                  ? t("findHint")
                  : cars.length >= SEARCH_LIMIT
                    ? tCars("tooMany", { count: SEARCH_LIMIT })
                    : tCars("resultCount", { count: cars.length })}
              </p>
              {cars.length > 0 && (
                <ul className="divide-y">
                  {cars.map((car) => {
                    const people = [
                      ...(car.contract ? [car.contract.driver] : []),
                      ...car.regularDrivers.map((regular) => regular.driver),
                    ];
                    const bookedOn = bookedWhen.get(car.id);
                    return (
                      <li key={car.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 py-3">
                        <PlateChip plate={car.plate} />
                        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          {people.length === 0 ? (
                            <span className="text-muted-foreground">{tCars("noContractHolder")}</span>
                          ) : (
                            people.map((person) => (
                              <span key={person.id} className="flex items-center gap-1.5">
                                <span className="font-medium">{person.name}</span>
                                {car.lineLinked.includes(person.id) && <LineBadge />}
                              </span>
                            ))
                          )}
                        </span>
                        {canMake &&
                          (bookedOn ? (
                            <span className="text-sm text-muted-foreground">{t("already", { when: bookedOn })}</span>
                          ) : (
                            <Link
                              href={`/appointments/new?car=${car.id}`}
                              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-primary hover:bg-muted"
                            >
                              <CalendarPlus className="size-4" aria-hidden />
                              {t("make")}
                            </Link>
                          ))}
                        {canLink && (
                          <Link
                            href={`/cars/${car.id}/line`}
                            className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-primary hover:bg-muted"
                          >
                            <MessageCircle className="size-4" aria-hidden />
                            {tLine("link")}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
        <MonthCalendar today={today} load={load} locale={locale} />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {requests.length > 0 && (
            <section className="rounded-card bg-card p-2 shadow-card">
              <SectionTitle icon={MessageCircle} title={t("requests.title")} count={requests.length} hint={t("requests.hint")} className="px-4 pt-3" />
              <ul className="divide-y">
                {requests.map((r) => (
                  <RequestRow key={r.id} request={r} locale={locale} showBranch={showBranch} repairTypes={repairTypes} />
                ))}
              </ul>
            </section>
          )}

          {open.length === 0 ? (
            <EmptyState icon={CalendarDays} title={t("emptyTitle")} body={t("emptyBody")} />
          ) : (
            [...byDay].map(([key, list]) => {
              const date = parseDateInput(key)!;
              const named = key === today ? t("dayToday") : key === tomorrow ? t("dayTomorrow") : null;
              const full = `${formatWeekday(date, locale)} ${formatDate(date, locale, "short")}`;
              return (
                <section
                  key={key}
                  id={`day-${key}`}
                  className="scroll-mt-4 rounded-card bg-card p-2 shadow-card target:ring-2 target:ring-primary/50"
                >
                  <h2 className="flex flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-1 text-lg leading-tight font-semibold">
                    {named ?? full}
                    {named && <span className="text-sm font-normal text-muted-foreground">{full}</span>}
                    <span className="ml-auto text-sm font-normal text-muted-foreground tabular-nums">
                      {t("carsBooked", { count: list.length })}
                    </span>
                  </h2>
                  <ul className="divide-y">
                    {list.map((a) => (
                      <AppointmentRow key={a.id} appointment={a} locale={locale} showBranch={showBranch} actions={canMake} inDay />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 md:grid-cols-2 xl:grid-cols-1">
          {followUp.length > 0 && (
            <section className="min-w-0 rounded-card bg-card p-5 shadow-card">
              <SectionTitle icon={PhoneCall} title={t("followUp")} count={followUp.length} hint={t("followUpHint")} />
              <ul className="mt-2 divide-y">
                {followUp.map((a) => (
                  <li key={a.id}>
                    <Link href={`#day-${toDateInput(a.day)}`} className="group flex items-center gap-3 py-3">
                      <PlateChip plate={a.car.plate} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm group-hover:text-primary-lo">{a.work}</span>
                        <span className="block truncate text-[13px] text-muted-foreground">
                          {followUpWhen.get(a.id)}
                        </span>
                      </span>
                      <StateBadge state={a.state} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {can(session.role, "oilchange.view") && (
            <Link
              href="/appointments/oil-changes"
              className="flex min-w-0 items-center gap-3 self-start rounded-card bg-card px-5 py-4 shadow-card hover:bg-muted"
            >
              <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full bg-primary-soft text-primary">
                <Droplet className="size-[18px]" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{tOil("link")}</span>
                <span className="block text-sm text-muted-foreground">{tOil("linkHint")}</span>
              </span>
              <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}
