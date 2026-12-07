import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { appointmentOfCar } from "@/lib/appointments";
import { getCar } from "@/lib/cars";
import { todayInput } from "@/lib/dates";
import { tenantContext } from "@/lib/session";
import { listRepairTypes } from "@/lib/work";
import { whenLabel } from "../appointment-row";
import { MakeAppointmentForm } from "./make-form";

// Booking a car in (issue 29): a day and a half-day, the work expected and
// the problem the driver reports. Sales and the counter.
export default async function NewAppointmentPage({ searchParams }: PageProps<"/appointments/new">) {
  const { session, db } = await tenantContext("appointment.make");
  const params = await searchParams;
  const carId = params.car;
  if (typeof carId !== "string") notFound();
  const car = await getCar(db, carId);
  if (!car) notFound();
  const [t, common, rawLocale] = await Promise.all([
    getTranslations("appointments"),
    getTranslations("common"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  // One after another: the local dev database mixes up simultaneous queries.
  const existing = await appointmentOfCar(db, car.id);
  const repairTypes = await listRepairTypes(db);
  const branches = session.branchId
    ? null
    : await db.branch.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const holder = car.contract?.driver ?? null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-5 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/appointments?plate=${encodeURIComponent(car.plate)}`}
            aria-label={common("back")}
            className="grid size-10 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <h1 className="text-xl font-semibold">{t("makeTitle")}</h1>
          <PlateChip plate={car.plate} size="xl" />
        </div>
        <p className="flex flex-wrap items-center gap-2">
          {holder ? (
            <>
              <span>{t("invitee", { name: holder.name })}</span>
              {car.lineLinked.includes(holder.id) && <LineBadge />}
            </>
          ) : (
            <span className="text-muted-foreground">{t("noInvitee")}</span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">{t("makeHint")}</p>
        {existing ? (
          <p className="rounded-[16px] bg-muted px-4 py-3">
            {t("already", { when: await whenLabel(existing.day, existing.half, locale) })}
          </p>
        ) : (
          <MakeAppointmentForm
            carId={car.id}
            today={todayInput()}
            repairTypes={repairTypes}
            branches={branches}
            initialRepairTypeId={typeof params.type === "string" ? params.type : undefined}
          />
        )}
      </section>
    </div>
  );
}
