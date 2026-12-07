import { ArrowLeft, Clock, Gauge, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { formatDate, formatTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { getVisit } from "@/lib/visits";
import { requisitionCounts } from "@/lib/requisitions";
import { listRepairTypes, listWork } from "@/lib/work";
import { WorkPanel } from "./work-panel";

// One Visit and the work on it (issue 15). The Mechanic records work here on
// the Branch's Tablet; the counter sees the same work with who added it. No
// price appears on this page.
export default async function VisitPage({ params }: PageProps<"/visits/[id]">) {
  const { session, db } = await tenantContext("visit.view");
  const { id } = await params;
  const visit = await getVisit(db, id);
  if (!visit) notFound();

  const [t, tVisits, rawLocale] = await Promise.all([
    getTranslations("work"),
    getTranslations("visits"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const canRecord = visit.closedAt == null && can(session.role, "work.record");
  // One after another: the local dev database mixes up simultaneous queries.
  const work = await listWork(db, visit.id);
  const options = canRecord ? await listRepairTypes(db) : [];
  const requisitions = await requisitionCounts(db, visit.id);
  // The people behind the car are for the counter (lib/access.ts).
  const counter = can(session.role, "counter.view");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="flex flex-wrap items-center gap-3">
            <PlateChip plate={visit.car.plate} size="xl" />
            <span className="text-xl font-semibold tabular-nums">{formatVisitNumber(visit.number)}</span>
          </h1>
          {visit.closedAt == null && (
            <span className="ml-auto rounded-full bg-ok/10 px-3 py-1 text-sm font-medium text-ok">
              {tVisits("stillOpen")}
            </span>
          )}
        </div>
        <p className="text-muted-foreground">
          {[visit.car.province, visit.car.cooperative.name, visit.branchName].filter(Boolean).join(" · ")}
        </p>

        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-lg">
          <li className="flex items-center gap-2">
            <Gauge className="size-5 text-muted-foreground" aria-hidden />
            {visit.mileageKm != null
              ? t("mileage", { km: visit.mileageKm.toLocaleString("en-US") })
              : visit.mileageMissingReason && tVisits(`reasons.${visit.mileageMissingReason}`)}
          </li>
          <li className="flex items-center gap-2">
            <Clock className="size-5 text-muted-foreground" aria-hidden />
            {t("openedAt", { date: formatDate(visit.openedAt, locale, "short"), time: formatTime(visit.openedAt) })}
          </li>
          <li className="flex basis-full items-start gap-2">
            <Wrench className="mt-1 size-5 flex-none text-muted-foreground" aria-hidden />
            <span className="font-medium">{visit.symptom}</span>
          </li>
        </ul>

        {counter && (
          <p className="rounded-[14px] bg-muted px-4 py-3 text-sm text-muted-foreground">
            {[
              t("charged", { name: visit.chargedName }),
              visit.chargedDriverId == null ? t("mismatch") : null,
              visit.broughtByName ? t("broughtBy", { name: visit.broughtByName }) : null,
              t("openedBy", { name: visit.openedByName }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        {visit.closedAt != null && <p className="text-muted-foreground">{t("closedNote")}</p>}
        <WorkPanel
          visitId={visit.id}
          canRecord={canRecord}
          canRequest={visit.closedAt == null && can(session.role, "requisition.create")}
          options={options}
          rows={work.map((row) => ({
            id: row.id,
            title: row.title,
            note: row.note,
            repairTypeId: row.repairTypeId,
            group: row.repairType?.group.name ?? null,
            addedByName: row.addedByName,
            // A Mechanic changes only their own work; the counter any (lib/work.ts).
            mine: session.role !== "MECHANIC" || row.addedByStaffId === session.staffId,
            requisitions: requisitions.get(row.id) ?? 0,
          }))}
        />
      </section>
    </div>
  );
}
