import { ArrowLeft, Banknote, Building2, Camera, CircleSlash, Clock, Gauge, History, Lock, MapPin, Package, PenLine, Printer, RotateCcw, Store, TriangleAlert, UserRound, Wrench, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomTab, BottomTabs } from "@/components/blocks/bottom-tabs";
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

// One Visit and the work on it (issue 15). The car is one quiet line on the
// ground. The counter gets two sides: at the left the white cards it acts in
// (the work, then the prices, Payers and closing the Visit, issue 23), at the
// right a grey rail it only reads (who is charged, the parts asked for, the
// photos). The Mechanic, on the Branch's Tablet, gets one job per screen with
// tabs at the bottom, and never sees a price (DESIGN.md).
export default async function VisitPage({ params, searchParams }: PageProps<"/visits/[id]">) {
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

  const header = (
    <header className="flex flex-col gap-2 px-1 sm:px-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href="/"
          aria-label={t("back")}
          className="grid size-12 flex-none place-items-center rounded-full bg-card shadow-card hover:bg-muted"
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
        <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-sm font-medium">
          {closed ? <Lock className="size-4" aria-hidden /> : <i aria-hidden className="size-2 rounded-full bg-ok" />}
          {closed ? tVisits("closed") : tVisits("stillOpen")}
        </span>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums sm:ml-auto">
          <Fact
            icon={Gauge}
            label={
              visit.mileageKm != null
                ? t("mileage", { km: visit.mileageKm.toLocaleString("en-US") })
                : visit.mileageMissingReason
                  ? tVisits(`reasons.${visit.mileageMissingReason}`)
                  : "-"
            }
          />
          <Fact
            icon={Clock}
            label={t("openedAt", { date: formatDate(visit.openedAt, locale, "short"), time: formatTime(visit.openedAt) })}
          />
          {/* The Mechanic needs the car and the problem; whose car it is, is for the counter. */}
          {counter && <Fact icon={Building2} label={visit.car.cooperative.name} />}
          {counter && visit.car.province && <Fact icon={MapPin} label={visit.car.province} />}
          {/* The Branch only for someone who sees every Branch. */}
          {!session.branchId && visit.branchName && <Fact icon={Store} label={visit.branchName} />}
        </p>
      </div>
      <p className="flex items-start gap-2 text-lg font-medium">
        <Wrench className="mt-1 size-5 flex-none text-muted-foreground" aria-hidden />
        {visit.symptom}
      </p>
    </header>
  );

  const workRows = work.map((row) => ({
    id: row.id,
    title: row.title,
    note: row.note,
    repairTypeId: row.repairTypeId,
    group: row.repairType?.group.name ?? null,
    addedByName: row.addedByName,
    // A Mechanic changes only their own work; the counter any (lib/work.ts).
    mine: session.role !== "MECHANIC" || row.addedByStaffId === session.staffId,
    requisitions: requisitions.get(row.id) ?? 0,
  }));
  const panelPhotos = photos.map((photo) => ({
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
  }));
  const canAddPhotos = !closed && can(session.role, "photo.add");
  const requisitionCards = requisitionList.map((requisition) => (
    <li key={requisition.id}>
      <RequisitionCard requisition={requisition} showWho showDate hideCar />
    </li>
  ));

  // The Tablet: one job per screen, the others a tab away.
  if (!counter) {
    const query = await searchParams;
    const tab = query.tab === "parts" || query.tab === "photos" ? query.tab : "work";
    const waiting = requisitionList.filter((requisition) => requisition.status === "WAITING").length;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-[18px]">
        {header}
        {tab === "work" && (
          <section className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-card sm:p-5">
            <SectionTitle icon={Wrench} title={t("title")} count={work.length} hint={closed ? t("closedNote") : undefined} />
            <WorkPanel
              visitId={visit.id}
              canRecord={canRecord}
              canRequest={!closed && can(session.role, "requisition.create")}
              options={options}
              rows={workRows}
              requisitionsHref={`/visits/${visit.id}?tab=parts`}
            />
          </section>
        )}
        {tab === "parts" && (
          <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card sm:p-5">
            <SectionTitle icon={Package} title={tReq("ofVisit", { count: requisitionList.length })} hint={tReq("ofVisitHint")} />
            {requisitionList.length === 0 ? (
              <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{tReq("mineEmpty")}</p>
            ) : (
              <ul className="flex flex-col gap-2">{requisitionCards}</ul>
            )}
          </section>
        )}
        {tab === "photos" && (
          <section className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-card sm:p-5">
            <SectionTitle
              icon={Camera}
              title={tPhotos("title", { count: photos.length })}
              hint={closed ? tPhotos("closedNote") : tPhotos("hint")}
            />
            <PhotoPanel visitId={visit.id} canChange={canAddPhotos} photos={panelPhotos} layout="touch" />
          </section>
        )}
        <BottomTabs label={t("tabsLabel")} columns={3}>
          <BottomTab href={`/visits/${visit.id}`} active={tab === "work"} icon={Wrench} label={t("tabWork")} count={work.length} />
          <BottomTab
            href={`/visits/${visit.id}?tab=parts`}
            active={tab === "parts"}
            icon={Package}
            label={t("tabParts")}
            count={waiting > 0 ? waiting : requisitionList.length}
            waiting={waiting > 0}
          />
          <BottomTab
            href={`/visits/${visit.id}?tab=photos`}
            active={tab === "photos"}
            icon={Camera}
            label={t("tabPhotos")}
            count={photos.length}
          />
        </BottomTabs>
      </div>
    );
  }

  // The counter: white cards to act in at the left, a grey rail to read at the right.
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-[18px]">
      {header}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="flex flex-col gap-4 rounded-card bg-card p-5 shadow-card sm:px-6">
            <SectionTitle icon={Wrench} title={t("title")} count={work.length} hint={closed ? t("closedNote") : undefined} />
            <WorkPanel
              visitId={visit.id}
              canRecord={canRecord}
              canRequest={!closed && can(session.role, "requisition.create")}
              options={options}
              rows={workRows}
              requisitionsHref="#requisitions"
            />
          </section>

          {bill && bill.items.length > 0 && (
            <section className="flex flex-col gap-4 rounded-card bg-card p-5 shadow-card sm:px-6">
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
            <section className="flex flex-col gap-3 rounded-card bg-card p-5 shadow-card sm:px-6">
              <SectionTitle icon={CircleSlash} title={tClosing("noRepairTitle")} hint={tClosing("noRepairHint")} />
              <ReasonForm visitId={visit.id} kind="noRepair" />
            </section>
          )}

          {bill && closed && visit.closedAt && (
            <section className="flex flex-col gap-3 rounded-card bg-card p-5 shadow-card sm:px-6">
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
            <section className="flex flex-col gap-2 rounded-card bg-card p-5 shadow-card sm:px-6">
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

        {/* To read, not to work in: flat on a darker grey, no lift, plain headings. */}
        <aside aria-label={t("railLabel")} className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
          <p className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            <Fact icon={Banknote} label={t("charged", { name: visit.chargedName })} className="text-base font-medium text-foreground" />
            {visit.chargedDriverId == null && <Fact icon={TriangleAlert} label={t("mismatch")} className="text-warn" />}
            {visit.broughtByName && <Fact icon={UserRound} label={t("broughtBy", { name: visit.broughtByName })} />}
            <Fact icon={PenLine} label={t("openedBy", { name: visit.openedByName })} />
          </p>

          {requisitionList.length > 0 && (
            <RailSection id="requisitions" icon={Package} title={tReq("ofVisit", { count: requisitionList.length })}>
              <ul className="flex flex-col gap-2">{requisitionCards}</ul>
            </RailSection>
          )}

          <RailSection
            icon={Camera}
            title={tPhotos("title", { count: photos.length })}
            hint={closed ? tPhotos("closedNote") : tPhotos("hint")}
          >
            <PhotoPanel visitId={visit.id} canChange={canAddPhotos} photos={panelPhotos} layout="rail" />
          </RailSection>
        </aside>
      </div>
    </div>
  );
}

/** One part of the counter's rail: a plain heading, so it does not read as a card to work in. */
function RailSection({
  id,
  icon: Icon,
  title,
  hint,
  children,
}: {
  id?: string;
  icon: LucideIcon;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-2.5 border-t border-foreground/10 pt-4">
      <div>
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon className="size-[18px] flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
          {title}
        </h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
