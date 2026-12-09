"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import type { FormAction, FormState } from "@/components/blocks/action-form";

/**
 * The checklist of Repair Types that count as an oil change. Unlike the
 * other settings forms it keeps its ticks after saving: they are the value.
 */
export function TypesForm({ action, submitLabel, children }: { action: FormAction; submitLabel: string; children: ReactNode }) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className="flex flex-col items-start gap-5 pt-2">
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="fill-primary inline-flex h-10 items-center rounded-[12px] px-4 text-sm font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        >
          {pending ? t("common.saving") : submitLabel}
        </button>
        {state.ok && !pending && (
          <span role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0b6b2e]">
            <Check className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {t("common.saved")}
          </span>
        )}
        {state.error && (
          <p role="alert" className="text-sm text-bad">
            {t(`errors.${state.error}`)}
          </p>
        )}
      </div>
    </form>
  );
}
