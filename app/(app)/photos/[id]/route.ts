import { notFound } from "next/navigation";
import { photoImage } from "@/lib/photos";
import { tenantContext } from "@/lib/session";

/**
 * One Visit photo (issue 26). Read through the person's own client, so staff
 * of another Branch, or a role that does not see photos, get nothing even
 * with the address. Never kept by the browser: a Tablet is shared, and the
 * next person signed in must be checked again, not served a stored copy.
 */
export async function GET(_request: Request, { params }: RouteContext<"/photos/[id]">) {
  const { db } = await tenantContext("visit.view");
  const { id } = await params;
  const image = await photoImage(db, id);
  if (!image) notFound();
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
