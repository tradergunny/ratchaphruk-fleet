import { ArrowLeft, ClipboardList, Clock, FileText, Lock, Signature, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { SignatureImage } from "@/components/blocks/signature-pad";
import { isLocale } from "@/i18n/config";
import { formatDate, formatTime } from "@/lib/dates";
import { branchMechanics } from "@/lib/handover";
import { can } from "@/lib/permissions";
import { getRequisition } from "@/lib/requisitions";
import { tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { RequisitionLines } from "../requisition-card";
import { HandoverForm } from "./handover-form";
import { SignPanel } from "./sign-panel";

const STATUS_CLASS = {
  WAITING: "bg-warn/15 text-warn",
  HANDED_OVER: "bg-primary-soft text-primary-lo",
  SIGNED: "bg-ok/10 text-ok",
} as const;

// One Parts Requisition (issue 18). The Storekeeper hands the parts over
// here, then the Mechanic signs on this same Tablet. Everyone who may see it
// sees what was asked for beside what was handed over, and once signed, who
// gave, who received, when, and the signature. No price appears here.
export default async function RequisitionPage({ params, searchParams }: PageProps<"/requisitions/[id]">) {
  const { session, db } = await tenantContext("requisition.view");
  const { id } = await params;
  const editing = (await searchParams).edit === "1";
  const requisition = await getRequisition(db, id);
  if (!requisition) notFound();

  const [t, rawLocale] = await Promise.all([getTranslations(), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const keeper = can(session.role, "requisition.handle") && session.branchId != null;
  const handing = keeper && (requisition.status === "WAITING" || (requisition.status === "HANDED_OVER" && editing));
  const signing = keeper && requisition.status === "HANDED_OVER" && !editing;

  // Names only: the price never reaches the parts room (lib/access.ts).
  const parts = handing ? await db.part.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const mechanics = signing && session.branchId ? await branchMechanics(session.workshopId, session.branchId) : [];

  const signed = requisition.status === "SIGNED" && requisition.signature != null && requisition.signedAt != null;
  const stamp = (at: Date) => `${formatDate(at, locale, "short")} ${formatTime(at)}`;
  const handoverLines = requisition.lines.map((line) => ({
    id: line.id,
    partId: line.partId,
    name: line.name,
    quantity: line.quantity,
    givenPartId: line.givenPartId,
    givenName: line.givenName,
    givenQuantity: line.givenQuantity,
  }));

  return (
    <div className={cn("mx-auto flex w-full flex-col gap-[18px]", signed ? "max-w-5xl" : "max-w-3xl")}>
      {/* The car is one quiet line on the ground, not a card (DESIGN.md). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          // Back to the car's Visit for those who can open it; else home.
          href={requisition.visitId && can(session.role, "visit.view") ? `/visits/${requisition.visitId}` : "/"}
          aria-label={t("work.back")}
          className="grid size-12 flex-none place-items-center rounded-full bg-card shadow-card hover:bg-muted"
        >
          <ArrowLeft className="size-6" aria-hidden />
        </Link>
        <h1 className="flex min-w-0 flex-wrap items-center gap-3">
          {requisition.plate ? (
            <>
              <PlateChip plate={requisition.plate} size="xl" />
              {requisition.workTitle && <span className="text-xl font-semibold">{requisition.workTitle}</span>}
            </>
          ) : (
            <span className="text-2xl font-semibold">{t("req.workshopUse")}</span>
          )}
        </h1>
        <span className={cn("rounded-full px-3 py-1 text-sm font-medium", STATUS_CLASS[requisition.status])}>
          {t(`req.status.${requisition.status}`)}
        </span>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums sm:ml-auto">
          {requisition.visitNumber != null && <span>{formatVisitNumber(requisition.visitNumber)}</span>}
          <Fact icon={Wrench} label={t("req.by", { name: requisition.requestedByName })}>
            {requisition.requestedByName}
          </Fact>
          <Fact icon={Clock} label={stamp(requisition.createdAt)} />
        </p>
      </div>

      {handing ? (
        <HandoverForm
          requisitionId={requisition.id}
          parts={parts}
          lines={handoverLines}
          title={<SectionTitle icon={ClipboardList} title={t("handover.toGive")} count={requisition.lines.length} />}
        />
      ) : (
        <div className={cn("grid items-start gap-4", signed && "lg:grid-cols-[minmax(0,1fr)_340px]")}>
          <section className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-card sm:p-5">
            <SectionTitle icon={ClipboardList} title={t("handover.parts")} count={requisition.lines.length} />
            <RequisitionLines lines={requisition.lines} />
            {!signed && requisition.handedOverByName && requisition.handedOverAt && (
              <p className="text-muted-foreground">
                {t("handover.handedOverBy", {
                  name: requisition.handedOverByName,
                  time: formatTime(requisition.handedOverAt),
                })}
              </p>
            )}
          </section>

          {signed && requisition.signature && requisition.signedAt && (
            // Signed: who asked, gave and received, to read only (the Two Sides Rule).
            <aside className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
              <RailSection icon={Lock} title={t("handover.record")} hint={t("handover.signedNote")}>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 tabular-nums">
                  <dt className="text-muted-foreground">{t("handover.recordAsked")}</dt>
                  <dd>
                    {requisition.requestedByName}
                    <span className="block text-sm text-muted-foreground">{stamp(requisition.createdAt)}</span>
                  </dd>
                  {requisition.handedOverByName && requisition.handedOverAt && (
                    <>
                      <dt className="text-muted-foreground">{t("handover.recordGiven")}</dt>
                      <dd>
                        {requisition.handedOverByName}
                        <span className="block text-sm text-muted-foreground">{stamp(requisition.handedOverAt)}</span>
                      </dd>
                    </>
                  )}
                  <dt className="text-muted-foreground">{t("handover.recordReceived")}</dt>
                  <dd>
                    {requisition.receivedByName}
                    <span className="block text-sm text-muted-foreground">{stamp(requisition.signedAt)}</span>
                  </dd>
                </dl>
                <SignatureImage
                  path={requisition.signature}
                  label={t("handover.signatureOf", {
                    name: requisition.receivedByName ?? "",
                  })}
                />
                {can(session.role, "requisition.pdf") && (
                  <a
                    href={`/requisitions/${requisition.id}/pdf`}
                    target="_blank"
                    rel="noopener"
                    className="flex h-11 items-center gap-2 self-start rounded-full bg-card px-4 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <FileText className="size-5" strokeWidth={1.75} aria-hidden />
                    {t("pdf.open")}
                  </a>
                )}
              </RailSection>
            </aside>
          )}
        </div>
      )}

      {signing && requisition.handedOverAt && (
        <section className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-card sm:p-5">
          <SectionTitle icon={Signature} title={t("handover.signTitle")}>
            <Link
              href={`/requisitions/${requisition.id}?edit=1`}
              className="flex min-h-9 items-center font-medium text-primary hover:underline"
            >
              {t("handover.editHandover")}
            </Link>
          </SectionTitle>
          <SignPanel
            // A changed handover starts signing again: a drawing never
            // carries over to different parts or quantities.
            key={requisition.handedOverAt.toISOString()}
            requisitionId={requisition.id}
            seen={requisition.handedOverAt.toISOString()}
            mechanics={mechanics}
            requestedById={requisition.requestedByStaffId}
          />
        </section>
      )}

      {requisition.status === "HANDED_OVER" && !keeper && (
        <p className="px-2 text-muted-foreground">{t("handover.waitingSign")}</p>
      )}
    </div>
  );
}
