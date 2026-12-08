import { CalendarDays, CalendarPlus, ChevronRight, CircleCheck, Droplet, ListChecks, MessageCircle, Reply } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SectionTitle } from "@/components/blocks/section-title";
import { EmptyState } from "@/components/blocks/empty-state";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { addDaysInput, formatDayMonth, formatWeekday, parseDateInput, toDateInput, todayInput } from "@/lib/dates";
import { pendingRequests } from "@/lib/appointment-requests";
import { appointmentsOfCars, openAppointments } from "@/lib/appointments";
import { findCars, SEARCH_LIMIT } from "@/lib/cars";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { requirePermission, tenantDb } from "@/lib/session";
import { listRepairTypes } from "@/lib/work";
import { PlateSearch } from "../plate-search";
import { ROW_BUTTON_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { AppointmentRow, whenLabel, type ListedAppointment } from "./appointment-row";
import { MonthCalendar, type DayLoad } from "./month-calendar";
import { RequestRow } from "./request-row";

// Appointments (issue 29): the one screen Sales has (decision 29), and the
// counter's list of Appointments to phone, rebook or wait for. A car is found
// by its plate, to book it in or to link its people's LINE (issue 28). A
// driver's own requests from LINE wait on top, for this Branch (issue 30).
//
// The Two Sides Rule (DESIGN.md): white cards at the left to act in (find a
// car, what waits for an answer, the diary), a flat grey rail at the right to
// read (the month, the oil-change list). Below 1024px the rail sits between
// what waits and the diary.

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

  // What waits for an answer has its buttons in its own list, and only there.
  // Someone who cannot act on it gets no such list: every Appointment then
  // stays in the diary.
  const waitingIds = new Set(canMake ? followUp.map((a) => a.id) : []);
  const waitingCount = requests.length + waitingIds.size;

  // The diary: each day's Appointments under the day itself, earliest first,
  // and what the calendar shows for it. A car that did not come is no longer
  // in the diary: it waits in the list above, to be booked again.
  const today = todayInput();
  const tomorrow = addDaysInput(today, 1);
  const diary = canMake ? open.filter((a) => a.state !== "missed") : open;
  const byDay = new Map<string, ListedAppointment[]>();
  for (const a of diary) {
    const key = toDateInput(a.day);
    byDay.set(key, [...(byDay.get(key) ?? []), a]);
  }
  const load = new Map<string, DayLoad>();
  for (const [key, list] of byDay) {
    load.set(key, { cars: list.length, followUp: list.filter((a) => a.state !== "confirmed").length });
  }
  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <h1 className="px-1 text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">{t("title")}</h1>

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

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4">
          {(canMake || canLink) && (
            <section className="flex flex-col gap-2 rounded-card bg-card p-4 shadow-card sm:p-5">
              <PlateSearch initial={typed} path="/appointments" />
              {plate && (
                <p className="px-1 text-sm text-muted-foreground" role="status">
                  {cars.length >= SEARCH_LIMIT
                    ? tCars("tooMany", { count: SEARCH_LIMIT })
                    : tCars("resultCount", { count: cars.length })}
                </p>
              )}
              {cars.length > 0 && (
                <ul className="divide-y">
                  {cars.map((car) => {
                    const people = [
                      ...(car.contract ? [car.contract.driver] : []),
                      ...car.regularDrivers.map((regular) => regular.driver),
                    ];
                    const bookedOn = bookedWhen.get(car.id);
                    return (
                      <li key={car.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1 py-2.5">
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
                        {canLink && (
                          <Link href={`/cars/${car.id}/line`} className={cn(ROW_BUTTON_CLASS, "px-3 text-primary hover:bg-muted")}>
                            <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden />
                            {tLine("link")}
                          </Link>
                        )}
                        {canMake &&
                          (bookedOn ? (
                            <span className="text-sm text-muted-foreground">{t("already", { when: bookedOn })}</span>
                          ) : (
                            <Link
                              href={`/appointments/new?car=${car.id}`}
                              className={cn(ROW_BUTTON_CLASS, "fill-primary hover:brightness-105")}
                            >
                              <CalendarPlus className="size-4" strokeWidth={1.75} aria-hidden />
                              {t("make")}
                            </Link>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {waitingCount > 0 && (
            <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card sm:p-5">
              <SectionTitle icon={Reply} title={t("waitingTitle")} count={waitingCount} />
              <ul className="flex flex-col gap-2">
                {requests.map((r) => (
                  <RequestRow key={r.id} request={r} locale={locale} showBranch={showBranch} repairTypes={repairTypes} />
                ))}
                {followUp.map((a) => (
                  <AppointmentRow key={a.id} appointment={a} locale={locale} showBranch={showBranch} actions list="waiting" />
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <MonthCalendar today={today} load={load} locale={locale} />
          {can(session.role, "oilchange.view") && (
            <Link
              href="/appointments/oil-changes"
              className="flex min-h-11 items-center gap-2 border-t border-foreground/10 pt-4 font-semibold hover:text-primary-lo"
            >
              <Droplet className="size-[18px] flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0 flex-1">{tOil("link")}</span>
              <ChevronRight className="size-5 flex-none text-muted-foreground" aria-hidden />
            </Link>
          )}
        </aside>

        {diary.length === 0 ? (
          waitingCount === 0 && <EmptyState icon={CalendarDays} title={t("emptyTitle")} body={t("emptyBody")} />
        ) : (
          <section className="flex min-w-0 flex-col gap-1 rounded-card bg-card p-4 shadow-card sm:p-5">
            <SectionTitle icon={ListChecks} title={t("coming")} count={diary.length} />
            {[...byDay].map(([key, list]) => {
              const date = parseDateInput(key)!;
              const named = key === today ? t("dayToday") : key === tomorrow ? t("dayTomorrow") : null;
              const full = `${formatWeekday(date, locale)} ${formatDayMonth(date, locale)}`;
              return (
                <section key={key} id={`day-${key}`} className="scroll-mt-4 rounded-[14px] pt-3 target:bg-primary-soft/60 target:px-3">
                  <h3 className="flex flex-wrap items-baseline gap-x-2 px-1 pb-1 leading-tight font-semibold">
                    {named ?? full}
                    {named && <span className="text-sm font-normal text-muted-foreground">{full}</span>}
                    <span className="ml-auto text-sm font-normal text-muted-foreground tabular-nums">
                      {t("carsBooked", { count: list.length })}
                    </span>
                  </h3>
                  <ul className="divide-y border-t">
                    {list.map((a) => (
                      <AppointmentRow
                        key={a.id}
                        appointment={a}
                        locale={locale}
                        showBranch={showBranch}
                        actions={canMake && !waitingIds.has(a.id)}
                        list="diary"
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
