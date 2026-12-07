"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FlagError } from "@/lib/abandoned-cars";
import type { CarError } from "@/lib/cars";
import type { AppointmentError } from "@/lib/appointments";
import type { LineLinkError } from "@/lib/line-link";
import type { IntervalResult } from "@/lib/oil-change";
import type { PartError } from "@/lib/parts";
import type { RequisitionError } from "@/lib/requisitions";
import type { StockError } from "@/lib/stock";
import type { WorkError } from "@/lib/work";
import type { AdminError } from "@/lib/staff-admin";
import { cn } from "@/lib/utils";

export type FormState = { error?: AdminError | CarError | WorkError | PartError | RequisitionError | StockError | LineLinkError | AppointmentError | FlagError | Extract<IntervalResult, { ok: false }>["error"]; ok?: true };
export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * A small form around one server action: shows the action's error in the
 * person's language, clears the fields after a success, and disables the
 * button while it runs.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  variant = "default",
  onSuccess,
}: {
  action: FormAction;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  variant?: "default" | "outline" | "destructive";
  /** Called after the action succeeds, once the fields are cleared. */
  onSuccess?: () => void;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    ref.current?.reset();
    onSuccess?.();
  }, [state, onSuccess]);

  return (
    <form ref={ref} action={formAction} className={cn("flex flex-wrap items-end gap-2.5", className)}>
      {children}
      <Button
        type="submit"
        disabled={pending}
        variant={variant}
        className={cn("h-10 px-4", variant === "default" && "fill-primary hover:brightness-105")}
      >
        {pending ? t("common.saving") : submitLabel}
      </Button>
      {state.error && (
        <p role="alert" className="basis-full text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}

/** A labelled field for ActionForm. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium", className)}>
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}
