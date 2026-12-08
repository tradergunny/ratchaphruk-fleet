import { ChevronRight, Clock, MapPin, Package, Wrench } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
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

/**
 * One Parts Requisition as a plain row: its car and work (or the workshop),
 * its parts, where it stands. No outline of its own (DESIGN.md): on a white
 * card the list parts its rows with a hairline; on a grey rail the row is
 * white. No price.
 */
export async function RequisitionCard({
  requisition,
  showWho = false,
  showDate = false,
  hideCar = false,
  hideStatus = false,
  surface = "card",
  branchName,
  trailing,
}: {
  requisition: RequisitionView;
  showWho?: boolean;
  /** With the date, for lists that reach back past today. */
  showDate?: boolean;
  /** On the Visit's own page: the car and the Visit number are already at the top. */
  hideCar?: boolean;
  /** Under a heading or tab that already says where it stands. */
  hideStatus?: boolean;
  /** "rail": a white row on the counter's grey rail. */
  surface?: "card" | "rail";
  /** For a Manager's list across Branches. */
  branchName?: string;
  /** A small button beside the row, outside its link (the PDF). */
  trailing?: ReactNode;
}) {
  const t = await getTranslations("req");
  const rawLocale = await getLocale();
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  return (
    <div className={cn("flex items-center gap-2", surface === "rail" && "rounded-[14px] bg-card")}>
      <Link
        href={`/requisitions/${requisition.id}`}
        className={cn(
          "group flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-2 rounded-[14px] py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-nowrap",
          surface === "rail" ? "px-3" : "px-2 hover:bg-muted/60",
        )}
      >
        {!hideCar && (
          <span className="flex w-[7.5rem] flex-none">
            {requisition.plate ? (
              <PlateChip plate={requisition.plate} />
            ) : (
              <span className="flex items-center gap-1.5 rounded-[7px] bg-muted px-2 py-0.5 text-sm font-medium text-muted-foreground">
                <Package className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
                {t("workshopUse")}
              </span>
            )}
          </span>
        )}
        {!hideStatus && (
          <span
            className={cn(
              "ml-auto flex-none rounded-full px-3 py-0.5 text-sm font-medium sm:order-last sm:ml-0",
              STATUS_CLASS[requisition.status],
            )}
          >
            {t(`status.${requisition.status}`)}
          </span>
        )}
        <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:basis-0">
          {requisition.plate && requisition.workTitle && <span className="font-semibold">{requisition.workTitle}</span>}
          <RequisitionLines lines={requisition.lines} />
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {!hideCar && requisition.visitNumber != null && (
              <span className="tabular-nums">{formatVisitNumber(requisition.visitNumber)}</span>
            )}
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
          </span>
        </div>
        {!trailing && surface === "card" && (
          <ChevronRight
            className="hidden size-5 flex-none self-center text-muted-foreground sm:order-last sm:block"
            aria-hidden
          />
        )}
      </Link>
      {trailing}
    </div>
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
