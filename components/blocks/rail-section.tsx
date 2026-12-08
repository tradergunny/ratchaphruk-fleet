import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * One part of a counter rail (DESIGN.md, the Two Sides Rule): a plain
 * heading, so it does not read as a card to work in. A thin rule parts it
 * from the section above.
 */
export function RailSection({
  id,
  icon: Icon,
  title,
  hint,
  trailing,
  children,
}: {
  id?: string;
  icon: LucideIcon;
  title: string;
  hint?: string;
  /** A short fact at the heading's right end. */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="flex scroll-mt-24 flex-col gap-2.5 border-t border-foreground/10 pt-4 first:border-t-0 first:pt-0"
    >
      <div>
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon className="size-[18px] flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span className="min-w-0 flex-1">{title}</span>
          {trailing && <span className="text-sm font-normal text-muted-foreground tabular-nums">{trailing}</span>}
        </h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
