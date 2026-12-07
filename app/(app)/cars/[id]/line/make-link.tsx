"use client";

import { Copy, QrCode } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { makeLineLinkAction, type MakeLinkState } from "./actions";

/**
 * Make a one-time link for one person, and show it as a QR code and as an
 * address to copy and send. The secret is shown once: making another link
 * gives a new one.
 */
export function MakeLink({ carId, driverId, name }: { carId: string; driverId: string; name: string }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState<MakeLinkState, FormData>(makeLineLinkAction, {});
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <form action={action}>
        <input type="hidden" name="carId" value={carId} />
        <input type="hidden" name="driverId" value={driverId} />
        <Button type="submit" disabled={pending} variant={state.url ? "outline" : "default"} className="h-10 px-4">
          <QrCode className="size-4" aria-hidden />
          {pending ? t("common.saving") : state.url ? t("lineLink.makeAgain") : t("lineLink.make")}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      {state.url && state.qrSvg && state.expires && (
        <div className="flex flex-col items-start gap-3 rounded-[16px] bg-muted px-4 py-4">
          <div
            role="img"
            aria-label={t("lineLink.qrAlt", { name })}
            className="size-56 rounded-[12px] bg-white p-2 [&>svg]:size-full"
            // An SVG drawn by the qrcode package from our own address.
            dangerouslySetInnerHTML={{ __html: state.qrSvg }}
          />
          <p className="text-sm font-medium">{t("lineLink.expires", state.expires)}</p>
          <div className="flex w-full flex-wrap items-center gap-2">
            <input
              readOnly
              value={state.url}
              aria-label={t("lineLink.copy")}
              onFocus={(event) => event.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-[12px] border border-input bg-card px-3 text-sm"
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4"
              onClick={async () => {
                await navigator.clipboard?.writeText(state.url!);
                setCopied(state.url!);
              }}
            >
              <Copy className="size-4" aria-hidden />
              {copied === state.url ? t("lineLink.copied") : t("lineLink.copy")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
