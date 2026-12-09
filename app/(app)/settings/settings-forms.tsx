"use client";

import { Check, Copy, Plus, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { FormAction, FormState } from "@/components/blocks/action-form";
import { cn } from "@/lib/utils";
import { GroupHead, QUIET_BUTTON, ROW_RULE, TEXT_BUTTON } from "./settings-frame";

// How a setting is changed (DESIGN.md, Settings): a value is read first and
// edited second. A form unfolds in place, saves one thing, and says so; an
// action that cannot be taken lightly asks once more before it runs.

const BUTTON = "inline-flex h-10 flex-none items-center justify-center gap-1.5 rounded-[12px] px-4 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
const TONES = {
  /** The view's one filled blue. */
  primary: cn(BUTTON, "fill-primary hover:brightness-105"),
  /** Saves a form on a row: strong, but not the blue. */
  ink: cn(BUTTON, "bg-foreground text-background hover:bg-foreground/85"),
  /** Goes through with something confirmed. */
  danger: cn(BUTTON, "bg-destructive text-white hover:bg-destructive/90"),
  quiet: QUIET_BUTTON,
  text: TEXT_BUTTON,
} as const;

/**
 * A form around one server action. It saves one thing: the button waits
 * while it runs, the action's error shows under it in the person's language,
 * and `onDone` is called once after a success.
 */
export function SaveForm({
  action,
  submitLabel,
  tone = "ink",
  onDone,
  onCancel,
  className,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  tone?: keyof typeof TONES;
  onDone?: () => void;
  /** Shows ยกเลิก before the submit button. */
  onCancel?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  const handled = useRef<FormState>(null);

  useEffect(() => {
    if (!state.ok || handled.current === state) return;
    handled.current = state;
    ref.current?.reset();
    onDone?.();
  }, [state, onDone]);

  return (
    <form ref={ref} action={formAction} className={cn("flex flex-wrap items-end gap-3", className)}>
      {children}
      {onCancel && (
        <button type="button" onClick={onCancel} className={cn(TEXT_BUTTON, "text-muted-foreground")}>
          {t("common.cancel")}
        </button>
      )}
      <button type="submit" disabled={pending} className={TONES[tone]}>
        {pending ? t("common.saving") : submitLabel}
      </button>
      {state.error && (
        <p role="alert" className="basis-full text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}

/** "บันทึกแล้ว", where the change was made. */
function Saved() {
  const t = useTranslations();
  return (
    <span role="status" className="inline-flex items-center gap-1.5 px-2 text-sm font-medium whitespace-nowrap text-[#0b6b2e]">
      <Check className="size-[18px]" strokeWidth={1.75} aria-hidden />
      {t("common.saved")}
    </span>
  );
}

/** A labelled field inside an unfolded form. */
export function SettingsField({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium", className)}>
      {label}
      {children}
      {hint && <span className="text-[12.5px] font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** One thing that can be done to a row. */
export type RowAction = {
  key: string;
  /** The word on the row. */
  label: string;
  /**
   * form: unfolds its fields under the row. confirm: asks once more, in
   * red, before it runs. direct: runs at once (nothing is lost by it).
   */
  kind: "form" | "confirm" | "direct";
  action: FormAction;
  /** The button that goes through with it. Defaults to the label. */
  submitLabel?: string;
  /** Hidden inputs, and for a form its fields. */
  fields?: ReactNode;
  /** For confirm: the question, and what will happen. */
  question?: string;
  detail?: string;
  /** How the word on the row looks, where it is not a plain word: a soft red or a Soft Grey button. */
  look?: "danger" | "quiet";
};

/**
 * A row with its quiet actions at the right end. One action is open at a
 * time; it unfolds under the row across the full width, and the row says
 * "บันทึกแล้ว" once it has gone through.
 */
export function ActionRow({
  as = "div",
  className,
  colSpan,
  actions,
  children,
}: {
  /** "tr" for a row of the people table: `children` are then its cells. */
  as?: "div" | "tr";
  className?: string;
  /** For "tr": how many columns the unfolded form spans. */
  colSpan?: number;
  actions: RowAction[];
  children: ReactNode;
}) {
  const t = useTranslations();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const open = actions.find((action) => action.key === openKey);

  const close = useCallback(() => setOpenKey(null), []);
  const done = useCallback(() => {
    setOpenKey(null);
    setSaved(true);
  }, []);

  // "บันทึกแล้ว" stands in for the row's actions for a moment, then they return.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [saved]);

  useEffect(() => {
    if (!openKey) return;
    // Straight to the first thing to type, or to the way out of a question.
    panel.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, button")?.focus();
  }, [openKey]);

  const ends = (
    <span className={cn("flex min-h-10 items-center justify-end gap-x-1", as === "tr" && "max-sm:flex-col max-sm:items-end")}>
      {saved && !open ? (
        <Saved />
      ) : open?.kind === "form" ? (
        <button type="button" onClick={close} className={cn(TEXT_BUTTON, "text-muted-foreground")}>
          {t("common.cancel")}
        </button>
      ) : (
        !open &&
        actions.map((action) =>
          action.kind === "direct" ? (
            <SaveForm key={action.key} action={action.action} submitLabel={action.label} tone={action.look === "quiet" ? "quiet" : "text"} onDone={done} className="justify-end gap-0">
              {action.fields}
            </SaveForm>
          ) : (
            <button
              key={action.key}
              type="button"
              onClick={() => {
                setSaved(false);
                setOpenKey(action.key);
              }}
              className={
                action.look === "danger"
                  ? cn(BUTTON, "bg-destructive/10 text-bad hover:bg-destructive/20")
                  : cn(TEXT_BUTTON, action.kind === "confirm" && "text-muted-foreground hover:bg-destructive/10 hover:text-bad")
              }
            >
              {action.label}
            </button>
          ),
        )
      )}
    </span>
  );

  const unfolded = open && (
    <div
      ref={panel}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
      className={cn("rounded-[14px] p-4", open.kind === "confirm" ? "bg-destructive/[0.07]" : "bg-muted")}
    >
      {open.kind === "confirm" ? (
        <SaveForm action={open.action} submitLabel={open.submitLabel ?? open.label} tone="danger" onDone={done} onCancel={close} className="items-center">
          <div className="min-w-60 flex-1">
            <p className="font-medium">{open.question}</p>
            {open.detail && <p className="text-sm text-muted-foreground">{open.detail}</p>}
          </div>
          {open.fields}
        </SaveForm>
      ) : (
        // The button lines up with the field, not with the hint under it.
        <SaveForm action={open.action} submitLabel={open.submitLabel ?? open.label} onDone={done} className="items-start [&>button]:mt-[25px]">
          {open.fields}
        </SaveForm>
      )}
    </div>
  );

  if (as === "tr") {
    return (
      <>
        <tr className={className}>
          {children}
          <td className="w-px border-t py-2.5 whitespace-nowrap">{ends}</td>
        </tr>
        {unfolded && (
          <tr>
            <td colSpan={colSpan} className="pb-3.5">
              {unfolded}
            </td>
          </tr>
        )}
      </>
    );
  }
  return (
    <div className={ROW_RULE}>
      <div className={className}>
        {children}
        {ends}
      </div>
      {unfolded && <div className="pb-3.5">{unfolded}</div>}
    </div>
  );
}

/**
 * A group whose heading can add to it: the button unfolds the form under the
 * heading and steps back to ยกเลิก while it is open, so the form's own
 * button is the only filled one.
 */
export function AddGroup({
  title,
  count,
  hint,
  addLabel,
  primary,
  action,
  submitLabel,
  fields,
  children,
}: {
  title: string;
  count?: number;
  hint?: string;
  /** Leave out where nothing can be added now (a closed Branch). */
  addLabel?: string;
  /** The page's one filled blue. Otherwise the button is quiet. */
  primary?: boolean;
  action: FormAction;
  submitLabel?: string;
  fields: ReactNode;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const done = useCallback(() => {
    setOpen(false);
    setSaved(true);
  }, []);

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>("input:not([type=hidden]), select")?.focus();
  }, [open]);

  return (
    <section className="px-5 py-6 sm:px-8">
      <GroupHead title={title} count={count} hint={hint}>
        {saved && !open && <Saved />}
        {addLabel &&
          (open ? (
            <button type="button" onClick={() => setOpen(false)} className={QUIET_BUTTON}>
              {t("common.cancel")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSaved(false);
                setOpen(true);
              }}
              className={primary ? TONES.primary : QUIET_BUTTON}
            >
              <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
              {addLabel}
            </button>
          ))}
      </GroupHead>
      {open && addLabel && (
        <div
          ref={panel}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className="mt-4 rounded-[14px] bg-muted p-4"
        >
          <SaveForm action={action} submitLabel={submitLabel ?? addLabel} tone="primary" onDone={done}>
            {fields}
          </SaveForm>
        </div>
      )}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** Copies an address the Manager has to paste somewhere else. */
export function CopyButton({ value, label, copiedLabel }: { value: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          // No clipboard here (an old browser, a page not served securely):
          // the address is still on the row to select by hand.
        }
      }}
      className={QUIET_BUTTON}
    >
      {copied ? <Check className="size-[18px]" strokeWidth={1.75} aria-hidden /> : <Copy className="size-[18px]" strokeWidth={1.75} aria-hidden />}
      <span role="status">{copied ? copiedLabel : label}</span>
    </button>
  );
}

/** Asks the server for the page again: a read-only check, run once more. */
export function RecheckButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => router.refresh())} className={QUIET_BUTTON}>
      <RotateCw className={cn("size-[18px]", pending && "animate-spin motion-reduce:animate-none")} strokeWidth={1.75} aria-hidden />
      {label}
    </button>
  );
}
