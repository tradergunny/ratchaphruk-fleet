"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/**
 * The printing pattern from AutomotiveOA (decision 39): the browser's own
 * print dialog, which prints or saves as PDF. Put the document inside an
 * element with the class `print-doc` (see the print rules in globals.css) and
 * this button beside it. Nothing uses it yet: the Repair Bill is release 2.
 */
export function PrintButton() {
  const t = useTranslations("common");
  return (
    <Button type="button" onClick={() => window.print()} className="no-print font-semibold">
      <Printer data-icon="inline-start" />
      {t("print")}
    </Button>
  );
}
