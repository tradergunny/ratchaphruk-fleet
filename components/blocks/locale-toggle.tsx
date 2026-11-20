"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

const NAMES: Record<(typeof locales)[number], string> = { th: "ไทย", en: "EN" };

// The Thai | English switch. Thai is the default; the choice is saved on the
// signed-in user's account (i18n/actions.ts).
export function LocaleToggle() {
  const locale = useLocale();
  const t = useTranslations("shell");
  const [isPending, startTransition] = useTransition();

  return (
    <div
      className="flex gap-0.5 rounded-full bg-card p-1 shadow-card"
      role="group"
      aria-label={t("language")}
    >
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          disabled={isPending}
          aria-pressed={l === locale}
          onClick={() => startTransition(() => setLocale(l))}
          className={cn(
            "min-w-11 rounded-full px-3 py-1.5 text-[13px] font-medium",
            l === locale
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {NAMES[l]}
        </button>
      ))}
    </div>
  );
}
