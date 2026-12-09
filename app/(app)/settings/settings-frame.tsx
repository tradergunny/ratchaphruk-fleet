import { ArrowLeft, Check, ChevronRight, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The one frame every settings page is built from (DESIGN.md, Settings):
// where you are and the way back on the ground, then one white card of
// titled groups parted by hairlines. No "use client" here, so server pages
// and the client forms (settings-forms.tsx) can both read it.

/** A quiet button: Soft Grey, 40px, for an action that is not the next thing to do. */
export const QUIET_BUTTON =
  "inline-flex h-10 flex-none items-center justify-center gap-1.5 rounded-[12px] bg-muted px-3.5 text-sm font-medium whitespace-nowrap outline-none hover:bg-[#ececee] focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/** A word that acts, at the end of a row: no fill until it is pointed at. */
export const TEXT_BUTTON =
  "inline-flex h-10 flex-none items-center justify-center rounded-[12px] px-2.5 text-sm font-medium whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/** One setting's columns: its name, what it is now, and what can be done to it. */
export const SETTING_GRID =
  "grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[220px_minmax(0,1fr)_auto]";

/** Rows part themselves with a hairline; the first has none. */
export const ROW_RULE = "border-t first:border-t-0";

/** The name of a setting, with the system's own word for it under it where that helps whoever fixes it. */
export function SettingName({ children, code }: { children: ReactNode; code?: string }) {
  return (
    <span className="text-muted-foreground max-sm:col-span-2">
      {children}
      {code && <code className="block font-sans text-xs text-faint">{code}</code>}
    </span>
  );
}

/** A setting that is only read: name, value, and something at the right. */
export function SettingRow({
  name,
  code,
  children,
  end,
}: {
  name: ReactNode;
  code?: string;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className={ROW_RULE}>
      <div className={SETTING_GRID}>
        <SettingName code={code}>{name}</SettingName>
        <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
        {end && <span className="flex items-center justify-end">{end}</span>}
      </div>
    </div>
  );
}

/** The page: a way back, the title, one line about it, then its cards. */
export function SettingsFrame({
  back,
  title,
  aside,
  lede,
  children,
}: {
  /** The way back, in words. The settings home has none. */
  back?: { href: string; label: string };
  title: ReactNode;
  /** A status beside the title. */
  aside?: ReactNode;
  lede?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[940px] flex-col gap-4">
      <header className="flex flex-col px-1 sm:px-2">
        {back ? (
          <Link
            href={back.href}
            className="flex min-h-11 w-fit items-center gap-1.5 text-[15px] font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-[18px]" aria-hidden />
            {back.label}
          </Link>
        ) : (
          <span aria-hidden className="h-2" />
        )}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <h1 className="text-[28px] leading-[1.2] font-medium tracking-[-0.025em]">{title}</h1>
          {aside}
        </div>
        {lede && <p className="mt-1 text-muted-foreground">{lede}</p>}
      </header>
      {children}
    </div>
  );
}

/** The white card. Its groups part themselves with hairlines. */
export function SettingsCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("divide-y rounded-card bg-card shadow-card", className)}>{children}</div>;
}

/** A group's heading: the title, a count, one line about it, an action at the right. */
export function GroupHead({
  title,
  count,
  hint,
  children,
}: {
  title: string;
  count?: number;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-lg leading-[1.3] font-semibold">
          {title}
          {count != null && <span className="ml-1.5 text-sm font-normal text-muted-foreground">({count})</span>}
        </h2>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** A titled group inside the card. */
export function SettingsGroup({
  id,
  title,
  count,
  hint,
  action,
  children,
}: {
  id?: string;
  title: string;
  count?: number;
  hint?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 px-5 py-6 sm:px-8">
      <GroupHead title={title} count={count} hint={hint}>
        {action}
      </GroupHead>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** A row that leads to a section: what it is, what it is set to now. */
export function SectionLink({
  id,
  href,
  icon: Icon,
  title,
  hint,
  dim,
  children,
}: {
  id?: string;
  href: string;
  icon: LucideIcon;
  title: string;
  hint?: string;
  /** Something no longer in use, such as a closed Branch. */
  dim?: boolean;
  /** The current value or state, at the right. */
  children?: ReactNode;
}) {
  return (
    <li id={id} className="scroll-mt-24 border-t first:border-t-0">
      <Link
        href={href}
        className="-mx-3 flex min-h-[68px] items-center gap-3.5 rounded-[14px] px-3 py-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-base font-medium", dim && "text-muted-foreground")}>{title}</span>
          {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
        </span>
        {children && <span className="flex-none text-sm text-muted-foreground max-sm:hidden">{children}</span>}
        <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
      </Link>
    </li>
  );
}

/** Where something stands, as a dot and a word. Never blue. */
export function State({ tone, children }: { tone: "ok" | "warn" | "off"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[7px] text-sm whitespace-nowrap",
        tone === "warn" && "font-medium text-warn",
        tone === "off" && "text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn("size-2 flex-none rounded-full", tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-[#c4560c]" : "bg-faint")}
      />
      {children}
    </span>
  );
}

/** The same, lifted onto the ground beside a page's title. */
export function StatePill({ tone, children }: { tone: "ok" | "warn" | "off"; children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-card px-3 py-1 shadow-card [&>span]:font-medium [&>span]:text-foreground">
      <State tone={tone}>{children}</State>
    </span>
  );
}

/** Whether one check passed, at the end of its row. */
export function Verdict({ ok, label }: { ok: boolean; label: string }) {
  const Icon = ok ? Check : X;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm whitespace-nowrap", ok ? "text-[#0b6b2e]" : "font-medium text-bad")}>
      <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}
