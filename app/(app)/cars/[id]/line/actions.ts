"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import QRCode from "qrcode";
import type { FormState } from "@/components/blocks/action-form";
import { isLocale } from "@/i18n/config";
import { formatDate, formatTime } from "@/lib/dates";
import { createLineLink, unlinkLine, type LineLinkError, type LinkStaff } from "@/lib/line-link";
import { actorOf, tenantContext } from "@/lib/session";

// Making and ending a person's LINE link to a car (issue 28). Sales, the
// Clerk and the Manager; lib/access.ts refuses anyone else at the data layer.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

async function staff(): Promise<LinkStaff> {
  const { session } = await tenantContext("line.link");
  return { ...actorOf(session), staffId: session.staffId, name: session.name };
}

/** The address this product is served at, as the staff member reached it. */
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const local = /^(localhost|127\.0\.0\.1|[^:]+\.localhost)(:\d+)?$/.test(host);
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}

export type MakeLinkState = {
  error?: LineLinkError;
  url?: string;
  qrSvg?: string;
  expires?: { date: string; time: string };
};

export async function makeLineLinkAction(_prev: MakeLinkState, formData: FormData): Promise<MakeLinkState> {
  const result = await createLineLink(await staff(), text(formData, "carId"), text(formData, "driverId"));
  if (!result.ok) return { error: result.error };
  const url = `${await origin()}/line/link/${result.token}`;
  const rawLocale = await getLocale();
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  return {
    url,
    qrSvg: await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }),
    expires: { date: formatDate(result.expiresAt, locale), time: formatTime(result.expiresAt) },
  };
}

export async function unlinkLineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await unlinkLine(await staff(), text(formData, "linkId"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { ok: true };
}
