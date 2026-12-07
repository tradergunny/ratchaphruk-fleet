import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A card's heading: a soft round icon, the title, a count and one line of
 * help. Children sit at the right end (a link, a button).
 */
export function SectionTitle({
  icon: Icon,
  title,
  count,
  hint,
  as: Heading = "h2",
  className,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  count?: number;
  hint?: ReactNode;
  /** The page's own title when the first card carries it. */
  as?: "h1" | "h2";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-[18px]" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <Heading className="flex min-h-9 flex-wrap items-center gap-x-1.5 text-lg leading-tight font-semibold">
          {title}
          {count != null && <span className="text-sm font-normal text-muted-foreground">({count})</span>}
        </Heading>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
