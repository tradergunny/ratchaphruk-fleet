"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import type { FormAction, FormState } from "@/components/blocks/action-form";
import { ROW_BUTTON_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";

/**
 * The one thing to do about a row of the office's worklist: say it has been
 * dealt with, so it leaves the list. Quiet Soft Grey, because the real work
 * happens in the cooperative's own program (DESIGN.md, the office worklist).
 */
export function DoneButton({ action, label, plate }: { action: FormAction; label: string; plate: string }) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});

  return (
    <form action={formAction} className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="submit"
        disabled={pending}
        className={cn(ROW_BUTTON_CLASS, "bg-muted hover:bg-[#ececee] disabled:opacity-60")}
      >
        <Check className="size-4" strokeWidth={1.75} aria-hidden />
        {pending ? t("common.saving") : label}
        <span className="sr-only">{plate}</span>
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}
