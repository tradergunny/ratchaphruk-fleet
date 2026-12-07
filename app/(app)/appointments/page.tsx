import { CalendarDays, CalendarPlus, ChevronRight, CircleCheck, Droplet, MessageCircle } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { pendingRequests } from "@/lib/appointment-requests";
import { appointmentsOfCars, openAppointments } from "@/lib/appointments";
import { findCars, SEARCH_LIMIT } from "@/lib/cars";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { requirePermission, tenantDb } from "@/lib/session";
import { listRepairTypes } from "@/lib/work";
import { PlateSearch } from "../plate-search";
import { AppointmentRow, whenLabel } from "./appointment-row";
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
  const confirmed = open.filter((a) => a.state === "confirmed");
  const cars = plate ? await findCars(db, plate) : [];
  const booked = await appointmentsOfCars(
    db,
    cars.map((car) => car.id),
  );
  const showBranch = !session.branchId;
  const bookedWhen = new Map<string, string>();
  for (const [carId, a] of booked) bookedWhen.set(carId, await whenLabel(a.day, a.half, locale));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <h1 className="px-2 text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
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

      {requests.length > 0 && (
        <section className="rounded-card bg-card p-2 shadow-card">
          <h2 className="px-4 pt-3 text-lg font-semibold">
            {t("requests.title")} <span className="text-sm font-normal text-muted-foreground">({requests.length})</span>
          </h2>
          <p className="px-4 text-sm text-muted-foreground">{t("requests.hint")}</p>
          <ul className="divide-y">
            {requests.map((r) => (
              <RequestRow key={r.id} request={r} locale={locale} showBranch={showBranch} repairTypes={repairTypes} />
            ))}
          </ul>
        </section>
      )}

      {(canMake || canLink) && (
        <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card">
          <div className="px-2">
            <h2 className="text-lg font-semibold">{t("findTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("findHint")}</p>
          </div>
          <PlateSearch initial={typed} path="/appointments" />
          {plate && (
            <p className="px-2 text-sm text-muted-foreground" role="status">
              {cars.length >= SEARCH_LIMIT ? tCars("tooMany", { count: SEARCH_LIMIT }) : tCars("resultCount", { count: cars.length })}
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
                  <li key={car.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3">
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
        </section>
      )}

      {can(session.role, "oilchange.view") && (
        <Link
          href="/appointments/oil-changes"
          className="flex items-center gap-3 rounded-card bg-card px-5 py-4 shadow-card hover:bg-muted"
        >
          <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-muted text-muted-foreground">
            <Droplet className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">{tOil("link")}</span>
            <span className="block text-sm text-muted-foreground">{tOil("linkHint")}</span>
          </span>
          <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
        </Link>
      )}

      {open.length === 0 ? (
        <EmptyState icon={CalendarDays} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <>
          {followUp.length > 0 && (
            <section className="rounded-card bg-card p-2 shadow-card">
              <h2 className="px-4 pt-3 text-lg font-semibold">
                {t("followUp")} <span className="text-sm font-normal text-muted-foreground">({followUp.length})</span>
              </h2>
              <p className="px-4 text-sm text-muted-foreground">{t("followUpHint")}</p>
              <ul className="divide-y">
                {followUp.map((a) => (
                  <AppointmentRow key={a.id} appointment={a} locale={locale} showBranch={showBranch} actions={canMake} />
                ))}
              </ul>
            </section>
          )}
          {confirmed.length > 0 && (
            <section className="rounded-card bg-card p-2 shadow-card">
              <h2 className="px-4 pt-3 text-lg font-semibold">
                {t("confirmedList")} <span className="text-sm font-normal text-muted-foreground">({confirmed.length})</span>
              </h2>
              <ul className="divide-y">
                {confirmed.map((a) => (
                  <AppointmentRow key={a.id} appointment={a} locale={locale} showBranch={showBranch} actions={canMake} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
