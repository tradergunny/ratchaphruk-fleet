import { ArrowLeft, FileText, Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            // Back to the car's Visit for those who can open it; else home.
            href={requisition.visitId && can(session.role, "visit.view") ? `/visits/${requisition.visitId}` : "/"}
            aria-label={t("work.back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="flex flex-wrap items-center gap-3">
            {requisition.plate ? (
              <>
                <PlateChip plate={requisition.plate} size="xl" />
                {requisition.visitNumber != null && (
                  <span className="text-xl font-semibold tabular-nums">
                    {formatVisitNumber(requisition.visitNumber)}
                  </span>
                )}
              </>
            ) : (
              <span className="text-2xl font-semibold">{t("req.workshopUse")}</span>
            )}
          </h1>
          <span
            className={cn("ml-auto rounded-full px-3 py-1 text-sm font-medium", STATUS_CLASS[requisition.status])}
          >
            {t(`req.status.${requisition.status}`)}
          </span>
        </div>
        <p className="text-muted-foreground">
          {[
            requisition.workTitle ? `${t("req.forWork")}: ${requisition.workTitle}` : null,
            t("req.by", { name: requisition.requestedByName }),
            `${formatDate(requisition.createdAt, locale, "short")} ${formatTime(requisition.createdAt)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>

        {handing ? (
          <HandoverForm
            requisitionId={requisition.id}
            parts={parts}
            lines={requisition.lines.map((line) => ({
              id: line.id,
              partId: line.partId,
              name: line.name,
              quantity: line.quantity,
              givenPartId: line.givenPartId,
              givenName: line.givenName,
              givenQuantity: line.givenQuantity,
            }))}
          />
        ) : (
          <RequisitionLines lines={requisition.lines} />
        )}

        {requisition.handedOverByName && requisition.handedOverAt && (
          <p className="text-muted-foreground">
            {t("handover.handedOverBy", {
              name: requisition.handedOverByName,
              time: formatTime(requisition.handedOverAt),
            })}
          </p>
        )}
      </section>

      {signing && requisition.handedOverAt && (
        <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold">{t("handover.signTitle")}</h2>
            <Link
              href={`/requisitions/${requisition.id}?edit=1`}
              className="ml-auto font-medium text-primary hover:underline"
            >
              {t("handover.editHandover")}
            </Link>
          </div>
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

      {requisition.status === "SIGNED" && requisition.signature && requisition.signedAt && (
        <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex items-center gap-2 font-medium text-ok">
              <Lock className="size-5" aria-hidden />
              {t("handover.signedNote")}
            </p>
            {can(session.role, "requisition.pdf") && (
              <a
                href={`/requisitions/${requisition.id}/pdf`}
                target="_blank"
                rel="noopener"
                className="ml-auto flex h-11 items-center gap-2 rounded-full bg-muted px-4 font-medium hover:bg-border"
              >
                <FileText className="size-5" aria-hidden />
                {t("pdf.open")}
              </a>
            )}
          </div>
          <p className="text-lg">
            {t("handover.receivedBy", {
              name: requisition.receivedByName ?? "",
              date: formatDate(requisition.signedAt, locale, "short"),
              time: formatTime(requisition.signedAt),
            })}
          </p>
          <SignatureImage
            path={requisition.signature}
            label={t("handover.signatureOf", { name: requisition.receivedByName ?? "" })}
          />
        </section>
      )}
    </div>
  );
}
