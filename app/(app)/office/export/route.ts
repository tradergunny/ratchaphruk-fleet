import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { exportRange, officeVisits } from "@/lib/office";
import { officeFile, officeFileName } from "@/lib/office-file";
import { actorOf, requirePermission } from "@/lib/session";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

/**
 * The office's file of closed Visits for a date range (issue 27): only what
 * Contract Holders owe. The Manager's alone; lib/office.ts checks the role
 * again. Its headings are always Thai, for the office's Thai program.
 */
export async function GET(request: Request) {
  const session = await requirePermission("office.export");
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (!exportRange(from, to)) {
    redirect(`/office?${new URLSearchParams({ from, to, invalid: "1" })}`);
  }
  const visits = (await officeVisits(actorOf(session), from, to))!;
  const t = await getTranslations({ locale: "th", namespace: "officeFile" });
  const file = officeFile(visits, (key) => t(`columns.${key}`), t("sheet"));
  return new Response(file, {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${officeFileName(from, to)}"`,
      // It carries names and amounts: never kept by a cache.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
