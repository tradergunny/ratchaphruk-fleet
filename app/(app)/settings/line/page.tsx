import { ArrowLeft, CircleCheck, CircleX } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { lineConnectionStatus, lineReady } from "@/lib/line-status";
import { requirePermission } from "@/lib/session";

// The Manager's check that the Workshop's own LINE Official Account is
// connected (issue 32). Read-only: it asks LINE which account the token
// belongs to and where its webhook points, and sends nothing to anyone. It
// never shows the token or the secret, only whether each is set.
export const dynamic = "force-dynamic";

/** This product's own webhook address, as the Manager reached the product. */
async function ownWebhook(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const local = /^(localhost|127\.0\.0\.1|[^:]+\.localhost)(:\d+)?$/.test(host);
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}/api/line/webhook`;
}

export default async function LineConnectionPage() {
  await requirePermission("line.connection");
  const t = await getTranslations("settings.line");
  const expected = await ownWebhook();
  const status = await lineConnectionStatus(
    {
      basicId: process.env.LINE_OA_BASIC_ID,
      secret: process.env.LINE_CHANNEL_SECRET,
      accessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
    },
    expected,
  );

  const checks: { key: string; ok: boolean; detail: string }[] = [
    {
      key: "basicId",
      ok: Boolean(status.basicId),
      detail: status.basicId ?? t("notSet"),
    },
    { key: "secret", ok: status.secretSet, detail: status.secretSet ? t("set") : t("notSet") },
    {
      key: "token",
      ok: status.token === "ok",
      detail: status.account
        ? t("tokenOk", { name: status.account.displayName, basicId: status.account.basicId })
        : t(`token_${status.token}`),
    },
    {
      key: "sameAccount",
      ok: status.basicIdMatches === true,
      detail: status.basicIdMatches === null ? t("unknown") : status.basicIdMatches ? t("same") : t("different"),
    },
    {
      key: "webhook",
      ok: status.webhookMatches === true,
      detail: status.webhook?.endpoint || t("unknown"),
    },
    {
      key: "useWebhook",
      ok: status.webhook?.active === true,
      detail: status.webhook ? (status.webhook.active ? t("on") : t("off")) : t("unknown"),
    },
  ];
  const ready = lineReady(status);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/settings"
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        </div>
        <p className="text-muted-foreground">{t("hint")}</p>
        <p
          role="status"
          className={`rounded-[14px] px-4 py-3 font-medium ${ready ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn"}`}
        >
          {ready ? t("ready") : t("notReady")}
        </p>
      </section>

      <section className="rounded-card bg-card p-2 shadow-card">
        <ul className="divide-y">
          {checks.map((check) => (
            <li key={check.key} className="flex items-start gap-3 px-4 py-3.5">
              {check.ok ? (
                <CircleCheck className="mt-0.5 size-5 flex-none text-ok" aria-label={t("pass")} />
              ) : (
                <CircleX className="mt-0.5 size-5 flex-none text-bad" aria-label={t("fail")} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t(`check_${check.key}`)}</span>
                <span className="block text-sm break-all text-muted-foreground">{check.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="px-4 pt-1 pb-4 text-sm text-muted-foreground">{t("expected", { url: expected })}</p>
      </section>
    </div>
  );
}
