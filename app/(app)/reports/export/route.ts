import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { exportRange } from "@/lib/office";
import { revenueReport } from "@/lib/reports";
import { reportFile, reportFileName } from "@/lib/reports-file";
import { actorOf, requirePermission } from "@/lib/session";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

/**
 * The revenue report as an Excel file (issue 34): the same figures as the
 * screen for the same days and Branch, by day, by month and by car. For the
 * Manager and the Clerk; lib/reports.ts checks the role again and keeps a
 * Clerk to their own Branch. Its headings are in the reader's language.
 */
export async function GET(request: Request) {
  const session = await requirePermission("reports.view");
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const branch = params.get("branch") ?? "";
  if (!exportRange(from, to)) {
    redirect(`/reports?${new URLSearchParams({ from, to })}`);
  }
  const report = (await revenueReport(actorOf(session), from, to, branch || undefined))!;
  const t = await getTranslations("reportsFile");
  const file = reportFile(report, {
    sheet: (sheet) => t(`sheets.${sheet}`),
    first: (sheet) => t(`first.${sheet}`),
    column: (key) => t(`columns.${key}`),
    total: t("total"),
  });
  return new Response(file, {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${reportFileName(from, to)}"`,
      // It carries amounts: never kept by a cache.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
