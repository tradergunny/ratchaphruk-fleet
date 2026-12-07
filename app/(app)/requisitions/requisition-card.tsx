import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { formatTime } from "@/lib/dates";
import type { RequisitionView } from "@/lib/requisitions";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";

const STATUS_CLASS = {
  WAITING: "bg-warn/15 text-warn",
  HANDED_OVER: "bg-primary-soft text-primary-lo",
  SIGNED: "bg-ok/10 text-ok",
} as const;

/** One Parts Requisition: its car and work (or the workshop), its parts, where it stands. No price. */
export async function RequisitionCard({ requisition, showWho = false }: { requisition: RequisitionView; showWho?: boolean }) {
  const t = await getTranslations("req");
  return (
    <article className="flex flex-col gap-3 rounded-[16px] bg-card px-4 py-3 ring-1 ring-border">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {requisition.plate ? (
          <>
            <PlateChip plate={requisition.plate} />
            {requisition.visitNumber != null && (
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
      <ul className="flex flex-col gap-1">
        {requisition.lines.map((line) => (
          <li key={line.id} className="flex items-baseline gap-3 text-lg">
            <span className="min-w-0 flex-1">
              {line.name}
              {line.partId == null && <span className="ml-2 text-sm text-muted-foreground">({t("typed")})</span>}
            </span>
            <span className="font-semibold tabular-nums">× {line.quantity}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        {[showWho ? t("by", { name: requisition.requestedByName }) : null, formatTime(requisition.createdAt)]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </article>
  );
}
