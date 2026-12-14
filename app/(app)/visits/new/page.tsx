import { ArrowLeft, ArrowRight, Building2, CarFront, History } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { appointmentOfCar } from "@/lib/appointments";
import { getCar } from "@/lib/cars";
import { formatDate } from "@/lib/dates";
import { tenantContext } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { visitsOfCar } from "@/lib/visits";
import { whenLabel } from "../../appointments/appointment-row";
import { OpenVisitForm } from "./open-visit-form";

// Opening a Visit takes one screen (issue 14), drawn as the Job Sheet's first
// page (DESIGN.md, Opening a Visit): the same white sheet and head a Visit is
// read in, the form as plain rows, the car's last few Visits beside them to
// read, and the one filled blue button at the foot.
export default async function NewVisitPage({ searchParams }: PageProps<"/visits/new">) {
  const { session, db } = await tenantContext("visit.open");
  const carId = (await searchParams).car;
  if (typeof carId !== "string") notFound();

  const car = await getCar(db, carId);
  if (!car) notFound();
  const [t, common, rawLocale] = await Promise.all([
    getTranslations("visits"),
    getTranslations("common"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  // A car's Visits at every Branch: see lib/visits.ts.
  const history = await visitsOfCar(session.workshopId, car.id);
  const branches = session.branchId
    ? null
    : await db.branch.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  // The car's Appointment at this Branch, if it has one to come (issue 29):
  // the form offers to do its planned work.
  const appointment = await appointmentOfCar(db, car.id, session.branchId);
  // The Visit already open is offered as a link only to someone who may read
  // it: asked through their own client, so another Branch's stays a sentence.
  const openInReach =
    history.open && (await db.visit.findFirst({ where: { id: history.open.id }, select: { id: true } }));

  const recent = (
    <aside className="border-t px-5 py-5 sm:px-8 lg:border-t-0 lg:border-l lg:px-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <History className="size-[18px] text-muted-foreground" strokeWidth={1.75} aria-hidden />
        {t("recent")}
      </h2>
      {history.recent.length === 0 ? (
        <p className="mt-2.5 text-sm text-muted-foreground">{t("recentEmpty")}</p>
      ) : (
        <ul className="mt-1.5 divide-y">
          {history.recent.map((visit) => (
            <li key={visit.id} className="flex flex-col py-3 last:pb-0">
              <span className="leading-snug font-medium">{visit.symptom}</span>
              <span className="text-[13.5px] text-muted-foreground tabular-nums">
                {formatDate(visit.openedAt, locale, "short")} · {visit.branch.name}
                {visit.mileageKm != null && ` · ${t("km", { km: visit.mileageKm.toLocaleString("en-US") })}`}
                {visit.closedAt == null && ` · ${t("stillOpen")}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
  const COLUMNS = "grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_300px]";

  return (
    <div className="mx-auto flex w-full max-w-[940px] flex-col rounded-card bg-card shadow-card">
      <header className="flex flex-col gap-3 border-b px-5 pt-5 pb-5 sm:px-8 sm:pt-6">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          <Link
            href={`/?plate=${encodeURIComponent(car.plate)}`}
            aria-label={common("back")}
            className="grid size-11 flex-none place-items-center rounded-full bg-muted outline-none hover:bg-ground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <PlateChip plate={car.plate} brand={car.brand} size="xl" province={car.province} />
          <h1 className="text-xl leading-snug font-semibold">{t("title")}</h1>
        </div>
        <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          <Fact icon={Building2} label={car.cooperative.name} />
        </p>
      </header>

      {history.open ? (
        <div className={COLUMNS}>
          <section className="flex flex-col items-start gap-3.5 px-5 pt-6 pb-7 sm:px-8">
            <h2 className="flex w-full items-center gap-2 rounded-[14px] bg-ok/10 px-4 py-2.5 font-medium text-ok">
              <CarFront className="size-5 flex-none" strokeWidth={1.75} aria-hidden />
              {t("inWorkshopTitle")}
            </h2>
            <p className="text-muted-foreground">
              {t("inWorkshopBody", {
                branch: history.open.branch.name,
                number: formatVisitNumber(history.open.number),
              })}
            </p>
            {openInReach && (
              <Link
                href={`/visits/${openInReach.id}`}
                className="flex h-14 items-center gap-2.5 rounded-[14px] px-7 text-[17px] font-medium outline-none fill-primary hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:w-full max-sm:justify-center"
              >
                {t("viewOpen")}
                <ArrowRight className="size-5" aria-hidden />
              </Link>
            )}
          </section>
          {recent}
        </div>
      ) : (
        <OpenVisitForm
          carId={car.id}
          columns={COLUMNS}
          holder={
            car.contract
              ? { name: car.contract.driver.name, since: formatDate(car.contract.startsOn, locale) }
              : null
          }
          lastMileageKm={history.lastMileageKm}
          branches={branches}
          appointment={
            appointment && {
              id: appointment.id,
              branchId: appointment.branchId,
              when: await whenLabel(appointment.day, appointment.half, locale),
              work: appointment.work,
              problem: appointment.problem,
            }
          }
        >
          {recent}
        </OpenVisitForm>
      )}
    </div>
  );
}
