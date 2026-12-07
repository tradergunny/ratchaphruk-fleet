import { notFound } from "next/navigation";
import { tenantContext } from "@/lib/session";

/**
 * The frozen PDF of a signed Parts Requisition (issue 19), exactly as saved
 * at signing: never rebuilt. For the Storekeeper, the Clerk and the Manager
 * (decision 27); the person's own client keeps them to their own Branch.
 * Opened in the browser, never printed by itself.
 */
export async function GET(_request: Request, { params }: RouteContext<"/requisitions/[id]/pdf">) {
  const { db } = await tenantContext("requisition.pdf");
  const { id } = await params;
  const row = await db.partsRequisition.findUnique({ where: { id }, select: { pdf: true, signedAt: true } });
  if (!row?.pdf) notFound();
  return new Response(new Uint8Array(row.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="requisition-${id}.pdf"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
