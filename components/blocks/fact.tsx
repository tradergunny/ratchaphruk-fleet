import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One small fact in a row: an icon and a word. With children, `label` is the
 * full phrase (hover and screen readers) and the children are what shows.
 */
export function Fact({
  icon: Icon,
  label,
  className,
  children,
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span className={cn("flex items-center gap-1.5", className)} title={children ? label : undefined}>
      <Icon className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
      {children ? (
        <>
          <span className="sr-only">{label}</span>
          <span aria-hidden>{children}</span>
        </>
      ) : (
        label
      )}
    </span>
  );
}
