import { redirect } from "next/navigation";
import { partsFile, partsFileName, partsReport } from "@/lib/parts-file";
import { actorOf, requirePermission } from "@/lib/session";
import { XLSX_CONTENT_TYPE } from "@/lib/xlsx";

/**
 * The Excel of parts handed out over a date range (issue 21), at one Branch
 * or every Branch ("all"). The Manager's alone; lib/parts-file.ts checks the
 * role again. A range or Branch that does not work goes back to the Daily
 * Overview, which says so.
 */
export async function GET(request: Request) {
  const session = await requirePermission("parts.export");
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const branch = params.get("branch") ?? "";
  const report = await partsReport(actorOf(session), branch === "all" ? null : branch, from, to);
  if (!report) {
    const back = { ...(branch && branch !== "all" ? { branch } : {}), from, to, partsBranch: branch, partsInvalid: "1" };
    redirect(`/overview?${new URLSearchParams(back)}`);
  }
  return new Response(partsFile(report, new Date()), {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${partsFileName(from, to)}"`,
      // It carries prices and names: never kept by a cache.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
