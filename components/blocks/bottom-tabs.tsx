import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const COLUMNS = { 2: "grid-cols-2", 3: "grid-cols-3" } as const;

/**
 * The screens of one Tablet page, as a white pill bar that stays in reach at
 * the bottom edge however long the list above it grows (DESIGN.md, One Job
 * Per Tablet Screen). Its parent is a flex column that fills the page.
 */
export function BottomTabs({ label, columns, children }: { label: string; columns: 2 | 3; children: ReactNode }) {
  return (
    <nav
      aria-label={label}
      className={`sticky bottom-4 mt-auto grid gap-1.5 rounded-full bg-card p-1.5 shadow-[0_18px_50px_-14px_rgba(17,17,19,.32),0_0_0_1px_var(--border)] ${COLUMNS[columns]}`}
    >
      {children}
    </nav>
  );
}

/** One screen in the bar. The selected one is Blue Soft, so it does not compete with the screen's action. */
export function BottomTab({
  href,
  active,
  icon: Icon,
  label,
  count,
  waiting = false,
}: {
  href: string;
  active: boolean;
  icon: LucideIcon;
  label: string;
  count: number;
  /** The count is of things still waiting: it shows in the waiting colour. */
  waiting?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-14 items-center justify-center gap-2 rounded-full text-lg font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
        active ? "bg-primary-soft text-primary-lo" : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <Icon className="size-6 flex-none" aria-hidden />
      {label}
      {count > 0 && (
        <span
          className={`rounded-full px-2.5 text-sm font-semibold tabular-nums ${
            waiting ? "bg-warn/10 text-warn" : active ? "bg-card text-primary-lo" : "bg-muted text-muted-foreground"
          }`}
        >
          {count}
        </span>
      )}
    </Link>
  );
}
