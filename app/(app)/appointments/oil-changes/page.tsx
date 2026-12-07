import { ArrowLeft, CalendarPlus, Droplet } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { formatDate, parseDateInput, todayInput } from "@/lib/dates";
import { DUE_WITHIN_DAYS, oilChangeList, oilChangeRepairType } from "@/lib/oil-change";
import { can } from "@/lib/permissions";
import { actorOf, tenantContext } from "@/lib/session";
import { whenLabel } from "../appointment-row";

const km = (value: number) => Math.round(value).toLocaleString("en-US");

// Oil changes due by mileage (issue 31): Sales, the Clerk and the Manager
// see the cars that are due, each on an estimated date, and book them in.
// Cars that cannot be estimated are listed with why, never guessed.
export default async function OilChangesPage() {
  const { session, db } = await tenantContext("oilchange.view");
  const [t, tAppointments, common, rawLocale] = await Promise.all([
    getTranslations("oilChange"),
    getTranslations("appointments"),
    getTranslations("common"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const list = await oilChangeList(db, actorOf(session));
  const oilType = await oilChangeRepairType(db);
  const canMake = can(session.role, "appointment.make");
  const today = parseDateInput(todayInput())!;
  const bookedWhen = new Map<string, string>();
  for (const car of list.due) {
    if (car.appointment) bookedWhen.set(car.carId, await whenLabel(car.appointment.day, car.appointment.half, locale));
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-[18px]">
      <div className="flex items-center gap-3 px-2">
        <Link
          href="/appointments"
          aria-label={common("back")}
          className="grid size-10 flex-none place-items-center rounded-full bg-card shadow-card hover:bg-muted"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
      </div>

      {list.intervalKm == null ? (
        <>
          <EmptyState icon={Droplet} title={t("intervalUnset")} body={t("intervalUnsetBody")} />
          {can(session.role, "workshop.settings") && (
            <Link href="/settings#oil-change" className="self-center font-medium text-primary hover:underline">
              {t("intervalUnsetManager")}
            </Link>
          )}
        </>
      ) : (
        <>
          <p className="px-2 text-sm text-muted-foreground">{t("intro", { km: km(list.intervalKm) })}</p>

          <section className="rounded-card bg-card p-2 shadow-card">
            <h2 className="px-4 pt-3 text-lg font-semibold">
              {t("due", { days: DUE_WITHIN_DAYS })}{" "}
              <span className="text-sm font-normal text-muted-foreground">({list.due.length})</span>
            </h2>
            {list.due.length === 0 ? (
              <p className="px-4 pt-1 pb-4 text-muted-foreground">{t("dueEmpty", { days: DUE_WITHIN_DAYS })}</p>
            ) : (
              <ul className="divide-y">
                {list.due.map((car) => {
                  const last = car.lastOilChange;
                  const lastDate = formatDate(last.at, locale, "short");
                  const bookedOn = bookedWhen.get(car.carId);
                  return (
                    <li key={car.carId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3">
                      <PlateChip plate={car.plate} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {t("dueOn", { date: formatDate(car.dueOn, locale, "short") })}
                          {car.dueOn < today && (
                            <span className="rounded-full bg-bad/10 px-2.5 py-0.5 text-sm text-bad">{t("overdue")}</span>
                          )}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {last.km == null
                            ? t("lastChange", { date: lastDate })
                            : t("lastChangeKm", { date: lastDate, km: km(last.km) })}
                          {" · "}
                          {t("perDay", { km: km(car.kmPerDay) })}
                        </span>
                      </span>
                      {bookedOn ? (
                        <span className="text-sm text-muted-foreground">{tAppointments("already", { when: bookedOn })}</span>
                      ) : (
                        canMake && (
                          <Link
                            href={`/appointments/new?car=${car.carId}${oilType ? `&type=${oilType.id}` : ""}`}
                            className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-primary hover:bg-muted"
                          >
                            <CalendarPlus className="size-4" aria-hidden />
                            {tAppointments("make")}
                          </Link>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {list.unknown.length > 0 && (
            <section className="rounded-card bg-card p-2 shadow-card">
              <h2 className="px-4 pt-3 text-lg font-semibold">
                {t("unknown")} <span className="text-sm font-normal text-muted-foreground">({list.unknown.length})</span>
              </h2>
              <p className="px-4 text-sm text-muted-foreground">{t("unknownHint")}</p>
              <ul className="divide-y">
                {list.unknown.map((car) => (
                  <li key={car.carId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3">
                    <PlateChip plate={car.plate} />
                    <span className="text-muted-foreground">{t(`reasons.${car.reason}`)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
