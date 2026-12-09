"use client";

import { Maximize2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const TOOL =
  "flex h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-muted px-3 text-[15px] font-medium outline-none hover:bg-ground focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * The side sheet a Visit opens in over the page the person was on (DESIGN.md,
 * the Visit Side Sheet). The page stays behind it, dimmed; the cross, Escape
 * or a tap outside goes back to it. Below 1024px the sheet fills the screen.
 */
export function VisitSheetFrame({
  label,
  fullHref,
  fullLabel,
  closeLabel,
  children,
}: {
  /** What the sheet holds, for a screen reader. */
  label: string;
  /** The Visit's own address: opens it as a full page. */
  fullHref: string;
  fullLabel: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.back();
    };
    document.addEventListener("keydown", close);
    // The page behind must not scroll under the sheet.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = overflow;
    };
  }, [router]);

  return (
    <div className="no-print fixed inset-0 z-50">
      <button
        type="button"
        aria-label={closeLabel}
        tabIndex={-1}
        onClick={() => router.back()}
        className="absolute inset-0 cursor-default bg-foreground/35 animate-in fade-in duration-200"
      />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full flex-col overflow-y-auto bg-card shadow-[0_18px_50px_-14px_rgba(17,17,19,0.32)] outline-none animate-in fade-in slide-in-from-right-10 duration-200 motion-reduce:animate-none lg:w-[940px] lg:rounded-l-card"
      >
        <div className="absolute top-5 right-5 z-20 flex gap-2 sm:top-6 sm:right-8">
          {/* A plain link: a full load shows the Visit as its own page. */}
          <a href={fullHref} className={TOOL}>
            <Maximize2 className="size-[18px]" strokeWidth={1.75} aria-hidden />
            <span className="max-sm:sr-only">{fullLabel}</span>
          </a>
          <button type="button" aria-label={closeLabel} onClick={() => router.back()} className={TOOL}>
            <X className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

/**
 * For someone whose Visit is a screen of its own (the Mechanic on the
 * Tablet): load the address in full, so the sheet never holds it.
 */
export function FullPageLoad() {
  useEffect(() => {
    window.location.replace(window.location.href);
  }, []);
  return null;
}
