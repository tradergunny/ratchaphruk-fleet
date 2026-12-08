import { Clock, MapPin, Wrench } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { formatDate, formatTime } from "@/lib/dates";
import type { RequisitionView } from "@/lib/requisitions";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";

const STATUS_CLASS = {
  WAITING: "bg-warn/15 text-warn",
  HANDED_OVER: "bg-primary-soft text-primary-lo",
  SIGNED: "bg-ok/10 text-ok",
} as const;

/** One Parts Requisition: its car and work (or the workshop), its parts, where it stands. No price. */
export async function RequisitionCard({
  requisition,
  showWho = false,
  showDate = false,
  hideCar = false,
  branchName,
}: {
  requisition: RequisitionView;
  showWho?: boolean;
  /** With the date, for lists that reach back past today. */
  showDate?: boolean;
  /** On the Visit's own page: the car and the Visit number are already at the top. */
  hideCar?: boolean;
  /** For a Manager's list across Branches. */
  branchName?: string;
}) {
  const t = await getTranslations("req");
  const rawLocale = await getLocale();
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  return (
    <Link
      href={`/requisitions/${requisition.id}`}
      className="flex flex-col gap-3 rounded-[16px] bg-card px-4 py-3 ring-1 ring-border hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {requisition.plate ? (
          <>
            {!hideCar && <PlateChip plate={requisition.plate} />}
            {!hideCar && requisition.visitNumber != null && (
              <span className="text-sm text-muted-foreground tabular-nums">
                {formatVisitNumber(requisition.visitNumber)}
              </span>
            )}
            {requisition.workTitle && <span className="font-semibold">{requisition.workTitle}</span>}
          </>
        ) : (
          <span className="font-semibold">{t("workshopUse")}</span>
        )}
        <span
          className={cn("ml-auto rounded-full px-3 py-1 text-sm font-medium", STATUS_CLASS[requisition.status])}
        >
          {t(`status.${requisition.status}`)}
        </span>
      </header>
      <RequisitionLines lines={requisition.lines} />
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {branchName && <Fact icon={MapPin} label={branchName} />}
        {showWho && (
          <Fact icon={Wrench} label={t("by", { name: requisition.requestedByName })}>
            {requisition.requestedByName}
          </Fact>
        )}
        <Fact
          icon={Clock}
          className="tabular-nums"
          label={
            showDate
              ? `${formatDate(requisition.createdAt, locale, "short")} ${formatTime(requisition.createdAt)}`
              : formatTime(requisition.createdAt)
          }
        />
      </p>
    </Link>
  );
}

/**
 * Each part: as asked for, and once handed over, what was actually given
 * beside it (decision 26). A swap, a typed name matched to the Parts List, a
 * changed quantity and an unavailable part each say so.
 */
export async function RequisitionLines({ lines }: { lines: RequisitionView["lines"] }) {
  const t = await getTranslations();
  return (
    <ul className="flex flex-col gap-2">
      {lines.map((line) => {
        const asked = (
          <>
            {line.name}
            {line.partId == null && <span className="ml-2 text-sm text-muted-foreground">({t("req.typed")})</span>}
          </>
        );
        if (line.givenQuantity == null || line.givenName == null) {
          return (
            <li key={line.id} className="flex items-baseline gap-3 text-lg">
              <span className="min-w-0 flex-1">{asked}</span>
              <span className="font-semibold tabular-nums">× {line.quantity}</span>
            </li>
          );
        }
        const unavailable = line.givenQuantity === 0;
        const otherPart = line.givenPartId !== line.partId || line.givenName !== line.name;
        const matched = otherPart && line.partId == null && line.givenPartId != null;
        return (
          <li key={line.id} className="flex flex-col gap-0.5">
            <div className="flex items-baseline gap-3 text-lg">
              <span className={cn("min-w-0 flex-1", unavailable && "text-muted-foreground line-through")}>
                {line.givenName}
              </span>
              {unavailable ? (
                <span className="rounded-full bg-bad/10 px-2.5 py-0.5 text-sm font-medium text-bad">
                  {t("handover.unavailable")}
                </span>
              ) : (
                <span className="font-semibold tabular-nums">× {line.givenQuantity}</span>
              )}
            </div>
            {(otherPart || line.givenQuantity !== line.quantity) && (
              <p className="text-sm text-muted-foreground">
                {otherPart && (
                  <span className="mr-2 rounded-full bg-warn/15 px-2 py-0.5 font-medium text-warn">
                    {matched ? t("handover.matched") : t("handover.swapped")}
                  </span>
                )}
                {t("handover.askedFor", { name: line.name, quantity: line.quantity })}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
