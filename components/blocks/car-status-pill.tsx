import { getTranslations } from "next-intl/server";
import type { CarStatus } from "@/lib/car-status";
import { cn } from "@/lib/utils";

/**
 * A car's status as one pill (lib/car-status.ts). Colour is status only
 * (DESIGN.md, the Status Is Not Accent Rule): green for finished, rust for a
 * car held up by parts, grey for the rest. Never blue.
 */
const TONE: Record<CarStatus, { pill: string; dot: string }> = {
  WAITING: { pill: "bg-muted text-muted-foreground", dot: "bg-faint" },
  REPAIRING: { pill: "bg-muted text-foreground", dot: "bg-foreground" },
  WAITING_PARTS: { pill: "bg-warn/10 text-warn", dot: "bg-warn" },
  DONE: { pill: "bg-ok/10 text-ok", dot: "bg-ok" },
  NO_REPAIR: { pill: "bg-muted text-muted-foreground", dot: "bg-faint" },
};

export async function CarStatusPill({
  status,
  days,
  size = "md",
  onGround = false,
  className,
}: {
  status: CarStatus;
  /** Nights in the workshop, shown from the second day on. */
  days?: number;
  size?: "md" | "lg";
  /** On the grey ground, not in a card: a grey pill becomes white so it still reads. */
  onGround?: boolean;
  className?: string;
}) {
  const t = await getTranslations("carStatus");
  const tone = TONE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap tabular-nums",
        size === "lg" ? "px-3.5 py-1.5 text-base" : "px-2.5 py-0.5 text-sm",
        onGround && (status === "WAITING" || status === "REPAIRING" || status === "NO_REPAIR")
          ? tone.pill.replace("bg-muted", "bg-card")
          : tone.pill,
        className,
      )}
    >
      <i aria-hidden className={cn("size-2 flex-none rounded-full", tone.dot)} />
      {t(status)}
      {days != null && days > 0 && <span className="font-normal opacity-80">· {t("days", { count: days })}</span>}
    </span>
  );
}
