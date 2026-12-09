"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * The printing pattern from AutomotiveOA (decision 39): the browser's own
 * print dialog, which prints or saves as PDF. Put the document inside an
 * element with the class `print-doc` (see the print rules in globals.css) and
 * this button beside it. It is the view's one filled blue button (DESIGN.md,
 * Buttons). The Repair Bill uses it (issue 24).
 */
export function PrintButton({ label }: { /** Names what is printed; "print" alone when left out. */ label?: string }) {
  const t = useTranslations("common");
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print flex h-[46px] items-center gap-2.5 rounded-[14px] fill-primary px-[22px] text-[15px] font-medium whitespace-nowrap outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Printer className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {label ?? t("print")}
    </button>
  );
}
