import { UserRound, UserRoundPlus } from "lucide-react";
import { cn } from "@/lib/utils";

/** The round mark beside a person: blue for the Contract Holder, grey for the rest. */
export function Avatar({ tone, className }: { tone: "holder" | "driver" | "empty"; className?: string }) {
  const Icon = tone === "empty" ? UserRoundPlus : UserRound;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-10 flex-none place-items-center rounded-full",
        tone === "holder" && "bg-primary-soft text-primary",
        tone === "driver" && "bg-muted text-muted-foreground",
        tone === "empty" && "bg-muted/60 text-faint",
        className,
      )}
    >
      <Icon className="size-5" strokeWidth={1.75} />
    </span>
  );
}
