import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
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

// Opening a Visit takes one screen (issue 14): the car, who it charges, the
// mileage, the symptom, and the car's last few Visits beside them.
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

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-[18px] lg:grid-cols-[1fr_320px]">
      <section className="flex flex-col gap-5 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/?plate=${encodeURIComponent(car.plate)}`}
            aria-label={common("back")}
            className="grid size-10 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <h1 className="sr-only">{t("title")}</h1>
          <PlateChip plate={car.plate} size="xl" />
          <span className="text-muted-foreground">
            {[car.province, car.cooperative.name].filter(Boolean).join(" · ")}
          </span>
        </div>

        {history.open ? (
          <div className="rounded-[16px] bg-muted px-4 py-4">
            <p className="font-semibold">{t("inWorkshopTitle")}</p>
            <p className="text-muted-foreground">
              {t("inWorkshopBody", {
                branch: history.open.branch.name,
                number: formatVisitNumber(history.open.number),
              })}
            </p>
          </div>
        ) : (
          <OpenVisitForm
            carId={car.id}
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
          />
        )}
      </section>

      <aside className="flex flex-col gap-2 self-start rounded-card bg-card p-5 shadow-card">
        <h2 className="text-sm font-semibold text-muted-foreground">{t("recent")}</h2>
        {history.recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("recentEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {history.recent.map((visit) => (
              <li key={visit.id} className="flex flex-col py-2.5">
                <span className="font-medium">{visit.symptom}</span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(visit.openedAt, locale, "short")} · {visit.branch.name}
                  {visit.mileageKm != null && ` · ${t("km", { km: visit.mileageKm.toLocaleString("en-US") })}`}
                  {visit.closedAt == null && ` · ${t("stillOpen")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
