import { TriangleAlert } from "lucide-react";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { lineConnectionStatus, lineReady } from "@/lib/line-status";
import { requirePermission } from "@/lib/session";
import { CopyButton, RecheckButton } from "../settings-forms";
import { SettingRow, SettingsCard, SettingsFrame, SettingsGroup, StatePill, Verdict } from "../settings-frame";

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
  const tSettings = await getTranslations("settings");
  const expected = await ownWebhook();
  const status = await lineConnectionStatus(
    {
      basicId: process.env.LINE_OA_BASIC_ID,
      secret: process.env.LINE_CHANNEL_SECRET,
      accessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
    },
    expected,
  );
  const ready = lineReady(status);
  const verdict = (ok: boolean) => <Verdict ok={ok} label={ok ? t("pass") : t("fail")} />;

  return (
    <SettingsFrame
      back={{ href: "/settings", label: tSettings("title") }}
      title={t("title")}
      aside={<StatePill tone={ready ? "ok" : "warn"}>{ready ? t("readyShort") : t("notReadyShort")}</StatePill>}
      lede={t("hint")}
    >
      <SettingsCard>
        <div className="px-5 pt-6 sm:px-8">
          <p
            role="status"
            className={`flex items-start gap-2.5 rounded-[14px] px-4 py-3 font-medium ${ready ? "bg-ok/10 text-[#0b6b2e]" : "bg-warn/10 text-warn"}`}
          >
            {!ready && <TriangleAlert className="mt-0.5 size-[18px] flex-none" strokeWidth={1.75} aria-hidden />}
            {ready ? t("ready") : t("notReady")}
          </p>
        </div>

        <div className="border-t-0!">
          <SettingsGroup title={t("account")} hint={t("accountHint")} action={<RecheckButton label={t("recheck")} />}>
            <SettingRow name={t("name_basicId")} code={t("check_basicId")} end={verdict(Boolean(status.basicId))}>
              {status.basicId ? <span className="font-medium">{status.basicId}</span> : t("notSet")}
            </SettingRow>
            <SettingRow name={t("name_secret")} code={t("check_secret")} end={verdict(status.secretSet)}>
              {status.secretSet ? t("set") : t("notSet")}
            </SettingRow>
            <SettingRow name={t("name_token")} code={t("check_token")} end={verdict(status.token === "ok")}>
              {status.account
                ? t("tokenOk", { name: status.account.displayName, basicId: status.account.basicId })
                : t(`token_${status.token}`)}
            </SettingRow>
            <SettingRow name={t("name_sameAccount")} end={verdict(status.basicIdMatches === true)}>
              {status.basicIdMatches === null ? t("unknown") : status.basicIdMatches ? t("same") : t("different")}
              <span className="block text-sm text-muted-foreground">{t("check_sameAccount")}</span>
            </SettingRow>
          </SettingsGroup>
        </div>

        <SettingsGroup title={t("webhook")} hint={t("webhookHint")}>
          <SettingRow name={t("name_expected")} end={<CopyButton value={expected} label={t("copy")} copiedLabel={t("copied")} />}>
            {expected}
          </SettingRow>
          <SettingRow name={t("name_webhook")} end={verdict(status.webhookMatches === true)}>
            {status.webhook?.endpoint || t("unknown")}
            {status.webhookMatches === false && <span className="block text-sm text-muted-foreground">{t("webhookDiffers")}</span>}
          </SettingRow>
          <SettingRow name={t("name_useWebhook")} end={verdict(status.webhook?.active === true)}>
            {status.webhook ? (status.webhook.active ? t("on") : t("off")) : t("unknown")}
          </SettingRow>
        </SettingsGroup>
      </SettingsCard>
    </SettingsFrame>
  );
}
