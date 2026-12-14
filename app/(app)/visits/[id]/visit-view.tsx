import { ArrowLeft, Banknote, Building2, Camera, Clock, Fuel, Gauge, Lock, Package, PenLine, Store, TriangleAlert, UserRound, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomTab, BottomTabs } from "@/components/blocks/bottom-tabs";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { PlateChip } from "@/components/blocks/plate-chip";
import { carLine } from "@/lib/car-make";
import { isLocale } from "@/i18n/config";
import { carStatus, daysIn } from "@/lib/car-status";
import { listReopenings, visitBill } from "@/lib/closing";
import { formatDate, formatTime } from "@/lib/dates";
import { carHref } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { tenantContext } from "@/lib/session";
import { formatVisitNumber } from "@/lib/visit-number";
import { getVisit } from "@/lib/visits";
import { visitRequisitions } from "@/lib/requisitions";
import { listRepairTypes, listWork } from "@/lib/work";
import { RequisitionCard } from "../../requisitions/requisition-card";
import { listPhotos } from "@/lib/photos";
import { JobSheet, type Closed } from "./job-sheet";
import { PhotoPanel } from "./photo-panel";
import { FullPageLoad, VisitSheetFrame } from "./visit-sheet-frame";
import { WorkPanel } from "./work-panel";

// One Visit and the work on it (issue 15). The counter gets one job sheet
// (DESIGN.md, the Job Sheet): the work, who pays, the prices and the parts in
// one list, the total and the one filled action at the foot. Opened from
// another page it is a side sheet over that page; at its own address, the same
// sheet as a page. The Mechanic, on the Branch's Tablet, gets one job per
// screen with tabs at the bottom, and never sees a price.
export async function VisitView({
  id,
  query,
  sheet,
}: {
  id: string;
  query: Record<string, string | string[] | undefined>;
  /** Opened over another page (app/(app)/@sheet), not at its own address. */
  sheet: boolean;
}) {
  const { session, db } = await tenantContext("visit.view");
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
  // Where the repair stands, read from the work and the parts asked for (lib/car-status.ts).
  const status = carStatus({
    closedAt: visit.closedAt,
    noRepairReason: visit.noRepairReason,
    workCount: work.length,
    partsWaiting: requisitionList.filter((requisition) => requisition.status === "WAITING").length,
  });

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
            <Link href={carHref(visit.car.id, "visit", { visit: visit.id })} aria-label={tHistory("link")} className="rounded-[10px] hover:opacity-80">
              <PlateChip plate={visit.car.plate} brand={visit.car.brand} size="xl" province={counter ? visit.car.province : null} />
            </Link>
          ) : (
            <PlateChip plate={visit.car.plate} brand={visit.car.brand} size="xl" province={counter ? visit.car.province : null} />
          )}
          <span className="text-xl font-semibold tabular-nums">{formatVisitNumber(visit.number)}</span>
        </h1>
        <CarStatusPill status={status} days={closed ? undefined : daysIn(visit.openedAt)} size="lg" onGround />
        {closed && (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Lock className="size-4" aria-hidden />
            {tVisits("closed")}
          </span>
        )}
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
          {carLine(visit.car) && <Fact icon={Fuel} label={carLine(visit.car)!} />}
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
  // Plain rows: parted by a hairline on the Tablet's white card, white on the counter's rail.
  const requisitionRows = (surface: "card" | "rail") =>
    requisitionList.map((requisition) => (
      <li key={requisition.id}>
        <RequisitionCard requisition={requisition} showWho showDate hideCar surface={surface} />
      </li>
    ));

  // The Tablet: one job per screen, the others a tab away. Never in the sheet.
  if (!counter) {
    if (sheet) return <FullPageLoad />;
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
              <ul className="divide-y">{requisitionRows("card")}</ul>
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

  // The counter: one job sheet.
  const pending = requisitionList.filter((requisition) => requisition.status !== "SIGNED");
  const charges = new Map((bill?.items ?? []).map((item) => [item.id, item]));
  const closedFacts: Closed | null =
    closed && visit.closedAt
      ? {
          line: bill
            ? tClosing("closedBy", {
                name: bill.visit.closedByName ?? "",
                date: formatDate(visit.closedAt, locale, "short"),
                time: formatTime(visit.closedAt),
              })
            : tVisits("closed"),
          noRepair: bill?.visit.noRepairReason ? tClosing("closedNoRepair", { reason: bill.visit.noRepairReason }) : null,
          billHref: bill && !bill.visit.noRepairReason && can(session.role, "bill.print") ? `/visits/${visit.id}/bill` : null,
          billOptional:
            bill && !bill.visit.noRepairReason && can(session.role, "bill.print") && bill.owedSatang === 0
              ? tBill("optional")
              : null,
          canReopen: can(session.role, "visit.reopen"),
          reopenings: reopenings.map((reopening) =>
            tClosing("reopened", {
              date: formatDate(reopening.createdAt, locale, "short"),
              time: formatTime(reopening.createdAt),
              name: reopening.reopenedByName,
              reason: reopening.reason,
            }),
          ),
        }
      : null;
  const plate = <PlateChip plate={visit.car.plate} brand={visit.car.brand} size="xl" province={visit.car.province} />;

  const body = (
    <>
      {/* Room at the right for the sheet's own two buttons. */}
      <header className={cn("flex flex-col gap-3 border-b px-5 pt-5 pb-5 sm:px-8 sm:pt-6", sheet && "pr-32 sm:pr-56")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {!sheet && (
            <Link
              href="/"
              aria-label={t("back")}
              className="grid size-11 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
          )}
          <h1 className="flex flex-wrap items-center gap-3">
            {can(session.role, "car.history") ? (
              <Link href={carHref(visit.car.id, "visit", { visit: visit.id })} aria-label={tHistory("link")} className="rounded-[10px] hover:opacity-80">
                {plate}
              </Link>
            ) : (
              plate
            )}
            <span className="text-xl font-semibold tabular-nums">{formatVisitNumber(visit.number)}</span>
          </h1>
          <CarStatusPill status={status} days={closed ? undefined : daysIn(visit.openedAt)} size="lg" />
        </div>
        <p className="text-xl leading-snug font-semibold">{visit.symptom}</p>
        <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground tabular-nums">
          <Fact icon={Banknote} label={t("charged", { name: visit.chargedName })} className="font-medium text-foreground" />
          {visit.chargedDriverId == null && <Fact icon={TriangleAlert} label={t("mismatch")} className="text-warn" />}
          {visit.broughtByName && <Fact icon={UserRound} label={t("broughtBy", { name: visit.broughtByName })} />}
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
          <Fact icon={Building2} label={visit.car.cooperative.name} />
          {carLine(visit.car) && <Fact icon={Fuel} label={carLine(visit.car)!} />}
          {/* The Branch only for someone who sees every Branch. */}
          {!session.branchId && visit.branchName && <Fact icon={Store} label={visit.branchName} />}
          <Fact icon={PenLine} label={t("openedBy", { name: visit.openedByName })} />
        </p>
      </header>

      <JobSheet
        visitId={visit.id}
        jobs={workRows.map((row) => ({ ...row, charge: charges.get(row.id) ?? null }))}
        options={options}
        canRecord={canRecord}
        canPrice={bill != null && !closed}
        totals={
          bill
            ? { owedSatang: bill.owedSatang, cooperativeSatang: bill.cooperativeSatang, unpricedParts: bill.unpricedParts }
            : null
        }
        waiting={pending.map((requisition) => ({
          id: requisition.id,
          workTitle: requisition.workTitle,
          status: tReq(`status.${requisition.status}`),
          parts: requisition.lines.map((line) => `${line.name} × ${line.quantity}`).join(", "),
        }))}
        pendingParts={pending.reduce((count, requisition) => count + requisition.lines.length, 0)}
        closed={closedFacts}
      >
        {requisitionList.length > 0 && (
          <section id="requisitions" className="flex scroll-mt-4 flex-col gap-1">
            <h2 className="flex items-center gap-2 font-semibold">
              <Package className="size-[18px] text-muted-foreground" strokeWidth={1.75} aria-hidden />
              {tReq("ofVisit", { count: requisitionList.length })}
            </h2>
            <ul className="divide-y">{requisitionRows("card")}</ul>
          </section>
        )}
        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Camera className="size-[18px] text-muted-foreground" strokeWidth={1.75} aria-hidden />
            {tPhotos("title", { count: photos.length })}
          </h2>
          <PhotoPanel visitId={visit.id} canChange={canAddPhotos} photos={panelPhotos} layout="sheet" />
        </section>
      </JobSheet>
    </>
  );

  if (sheet) {
    return (
      <VisitSheetFrame
        label={tVisits("sheetLabel", { plate: visit.car.plate })}
        fullHref={`/visits/${visit.id}`}
        fullLabel={tVisits("openFull")}
        closeLabel={tVisits("closeSheet")}
      >
        {body}
      </VisitSheetFrame>
    );
  }
  return <div className="mx-auto flex w-full max-w-[940px] flex-1 flex-col rounded-card bg-card shadow-card">{body}</div>;
}
