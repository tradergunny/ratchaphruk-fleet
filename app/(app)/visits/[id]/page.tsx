import { ArrowLeft, Banknote, Building2, Camera, CircleSlash, Clock, Gauge, History, Lock, MapPin, Package, PenLine, Printer, RotateCcw, Store, TriangleAlert, UserRound, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { listReopenings, visitBill } from "@/lib/closing";
import { formatDate, formatTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { getVisit } from "@/lib/visits";
import { visitRequisitions } from "@/lib/requisitions";
import { listRepairTypes, listWork } from "@/lib/work";
import { RequisitionCard } from "../../requisitions/requisition-card";
import { listPhotos } from "@/lib/photos";
import { BillPanel, ReasonForm } from "./bill-panel";
import { PhotoPanel } from "./photo-panel";
import { WorkPanel } from "./work-panel";

// One Visit and the work on it (issue 15). The Mechanic records work here on
// the Branch's Tablet; the counter sees the same work with who added it.
// Below it, for the counter only, the prices and Payers, and closing the
// Visit (issue 23). Nobody else sees a price here.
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
  const tClosing = await getTranslations("closing");
  const tBill = await getTranslations("bill");
  const tHistory = await getTranslations("carHistory");
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const canRecord = visit.closedAt == null && can(session.role, "work.record");
  // One after another: the local dev database mixes up simultaneous queries.
  const work = await listWork(db, visit.id);
  const options = canRecord ? await listRepairTypes(db) : [];
  const requisitionList = await visitRequisitions(db, visit.id);
  const requisitions = new Map<string, number>();
  for (const requisition of requisitionList) {
    if (requisition.workItemId) {
      requisitions.set(requisition.workItemId, (requisitions.get(requisition.workItemId) ?? 0) + 1);
    }
  }
  const tReq = await getTranslations("req");
  const tPhotos = await getTranslations("photos");
  const photos = await listPhotos(db, visit.id);
  // The people behind the car are for the counter (lib/access.ts).
  const counter = can(session.role, "counter.view");
  const closer = can(session.role, "visit.close");
  const bill = closer ? await visitBill(db, visit.id) : null;
  const reopenings = closer ? await listReopenings(db, visit.id) : [];
  const closed = visit.closedAt != null;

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
            {can(session.role, "car.history") ? (
              <Link href={`/cars/${visit.car.id}`} aria-label={tHistory("link")} className="rounded-[10px] hover:opacity-80">
                <PlateChip plate={visit.car.plate} size="xl" />
              </Link>
            ) : (
              <PlateChip plate={visit.car.plate} size="xl" />
            )}
            <span className="text-xl font-semibold tabular-nums">{formatVisitNumber(visit.number)}</span>
          </h1>
          {closed ? (
            <span className="ml-auto flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-sm font-medium">
              <Lock className="size-4" aria-hidden />
              {tVisits("closed")}
            </span>
          ) : (
            <span className="ml-auto rounded-full bg-ok/10 px-3 py-1 text-sm font-medium text-ok">
              {tVisits("stillOpen")}
            </span>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          {visit.car.province && <Fact icon={MapPin} label={visit.car.province} />}
          <Fact icon={Building2} label={visit.car.cooperative.name} />
          {visit.branchName && <Fact icon={Store} label={visit.branchName} />}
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
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-[14px] bg-muted px-4 py-3 text-sm text-muted-foreground">
            <Fact icon={Banknote} label={t("charged", { name: visit.chargedName })} className="font-medium text-foreground" />
            {visit.chargedDriverId == null && <Fact icon={TriangleAlert} label={t("mismatch")} className="text-warn" />}
            {visit.broughtByName && <Fact icon={UserRound} label={t("broughtBy", { name: visit.broughtByName })} />}
            <Fact icon={PenLine} label={t("openedBy", { name: visit.openedByName })} />
          </p>
        )}
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <SectionTitle icon={Wrench} title={t("title")} hint={visit.closedAt != null ? t("closedNote") : undefined} />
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

      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <SectionTitle icon={Camera} title={tPhotos("title", { count: photos.length })} hint={closed ? tPhotos("closedNote") : tPhotos("hint")} />
        <PhotoPanel
          visitId={visit.id}
          canChange={!closed && can(session.role, "photo.add")}
          photos={photos.map((photo) => ({
            id: photo.id,
            width: photo.width,
            height: photo.height,
            caption: tPhotos("caption", {
              name: photo.addedByName,
              date: formatDate(photo.createdAt, locale, "short"),
              time: formatTime(photo.createdAt),
            }),
            // A Mechanic removes only their own photos; the counter any (lib/photos.ts).
            mine: session.role !== "MECHANIC" || photo.addedByStaffId === session.staffId,
          }))}
        />
      </section>

      {requisitionList.length > 0 && (
        <section
          id="requisitions"
          className="flex scroll-mt-24 flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8"
        >
          <SectionTitle icon={Package} title={tReq("ofVisit", { count: requisitionList.length })} hint={tReq("ofVisitHint")} />
          <ul className="flex flex-col gap-2">
            {requisitionList.map((requisition) => (
              <li key={requisition.id}>
                <RequisitionCard requisition={requisition} showWho showDate />
              </li>
            ))}
          </ul>
        </section>
      )}

      {bill && bill.items.length > 0 && (
        <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
          <SectionTitle
            icon={Banknote}
            title={tClosing("title")}
            hint={closed ? tClosing("chargedTo", { name: visit.chargedName }) : tClosing("hint")}
          />
          <BillPanel
            visitId={visit.id}
            items={bill.items}
            owedSatang={bill.owedSatang}
            cooperativeSatang={bill.cooperativeSatang}
            unpricedParts={bill.unpricedParts}
            waiting={requisitionList
              .filter((requisition) => requisition.status !== "SIGNED")
              .map((requisition) => ({
                id: requisition.id,
                workTitle: requisition.workTitle,
                status: tReq(`status.${requisition.status}`),
                parts: requisition.lines.map((line) => `${line.name} × ${line.quantity}`).join(", "),
              }))}
            canEdit={!closed}
          />
        </section>
      )}

      {bill && !closed && bill.items.length === 0 && (
        <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
          <SectionTitle icon={CircleSlash} title={tClosing("noRepairTitle")} hint={tClosing("noRepairHint")} />
          <ReasonForm visitId={visit.id} kind="noRepair" />
        </section>
      )}

      {bill && closed && visit.closedAt && (
        <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
          <p className="flex items-center gap-2 font-medium">
            <Lock className="size-5" aria-hidden />
            {tClosing("closedBy", {
              name: bill.visit.closedByName ?? "",
              date: formatDate(visit.closedAt, locale, "short"),
              time: formatTime(visit.closedAt),
            })}
          </p>
          {bill.visit.noRepairReason ? (
            <p className="text-lg">{tClosing("closedNoRepair", { reason: bill.visit.noRepairReason })}</p>
          ) : (
            can(session.role, "bill.print") && (
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/visits/${visit.id}/bill`}
                  className="flex h-12 items-center gap-2 rounded-[12px] fill-primary px-5 font-medium hover:brightness-105"
                >
                  <Printer className="size-5" aria-hidden />
                  {tBill("open")}
                </Link>
                {/* Nothing for the Contract Holder to pay: the bill need not be printed. */}
                {bill.owedSatang === 0 && <p className="text-muted-foreground">{tBill("optional")}</p>}
              </div>
            )
          )}
          {can(session.role, "visit.reopen") && (
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <SectionTitle icon={RotateCcw} title={tClosing("reopenTitle")} hint={tClosing("reopenHint")} />
              <ReasonForm visitId={visit.id} kind="reopen" />
            </div>
          )}
        </section>
      )}

      {reopenings.length > 0 && (
        <section className="flex flex-col gap-2 rounded-card bg-card px-5 py-5 shadow-card sm:px-8">
          <SectionTitle icon={History} title={tClosing("reopenings")} />
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {reopenings.map((reopening) => (
              <li key={reopening.id}>
                {tClosing("reopened", {
                  date: formatDate(reopening.createdAt, locale, "short"),
                  time: formatTime(reopening.createdAt),
                  name: reopening.reopenedByName,
                  reason: reopening.reason,
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
