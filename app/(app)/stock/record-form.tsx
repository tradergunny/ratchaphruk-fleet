"use client";

import { ChevronDown, Lock, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import type { FormState } from "@/components/blocks/action-form";
import type { StockEntryKind } from "@/lib/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { recordStockAction } from "./actions";
import type { ShelfRow } from "./shelf";

const KINDS = ["RECEIVED", "OPENING", "CORRECTION"] as const satisfies readonly StockEntryKind[];
type Kind = (typeof KINDS)[number];

const TOUCH_FIELD =
  "h-14 w-full rounded-[14px] border-2 border-transparent bg-muted px-4 text-lg outline-none focus-visible:border-primary focus-visible:bg-card";
const STEP_BUTTON =
  "grid size-14 flex-none place-items-center rounded-[14px] bg-muted outline-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50 disabled:text-faint/50 disabled:hover:bg-muted";

/** The first entry is the opening count; after it, stock comes in. */
const usual = (part: ShelfRow | undefined): Kind => (part && !part.started ? "OPENING" : "RECEIVED");

/**
 * Recording stock on the Tablet, one job on the screen (DESIGN.md, the parts
 * room): every control is 56px for a finger, the quantity has a minus and a
 * plus (a Tablet's number pad has no minus sign for a correction), and the
 * one filled bar finishes the job, after the card. The rules stay in
 * lib/stock.ts: this form only keeps a person from choices it would refuse.
 */
export function RecordForm({
  branchId,
  parts,
  initialPartId,
  today,
  doneHref,
}: {
  branchId: string;
  parts: ShelfRow[];
  initialPartId: string;
  /** "YYYY-MM-DD", Bangkok. */
  today: string;
  /** Where to go once saved: the entries, with this one first. */
  doneHref: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [state, formAction, pending] = useActionState<FormState, FormData>(recordStockAction, {});
  const [partId, setPartId] = useState(initialPartId);
  const part = parts.find((option) => option.id === partId);
  const [kind, setKind] = useState<Kind>(usual(part));
  const [quantity, setQuantity] = useState("");

  useEffect(() => {
    if (state.ok) router.push(doneHref);
  }, [state, router, doneHref]);

  const correction = kind === "CORRECTION";
  const whole = /^-?\d+$/.test(quantity.trim()) ? Number(quantity.trim()) : null;
  const lowest = correction ? -Infinity : 1;
  const step = (by: number) => {
    let next = (whole ?? 0) + by;
    // Nothing is recorded as zero: a correction steps over it.
    if (next === 0) next += by;
    setQuantity(String(Math.max(lowest, next)));
  };

  return (
    <form action={formAction} className="flex flex-col gap-[18px]">
      <input type="hidden" name="branchId" value={branchId} />
      <input type="hidden" name="kind" value={kind} />

      <section className="flex flex-col gap-[18px] rounded-card bg-card p-4 shadow-card sm:p-5">
        <label className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm text-muted-foreground">
            {t("stock.part")}
            {part && (
              <span className="text-foreground">
                {part.started
                  ? t.rich("stock.leftNow", {
                      count: part.left,
                      b: (chunks) => <span className="font-semibold tabular-nums">{chunks}</span>,
                    })
                  : t("stock.notStarted")}
              </span>
            )}
          </span>
          <span className="relative flex items-center">
            <select
              name="partId"
              required
              value={partId}
              onChange={(event) => {
                setPartId(event.target.value);
                setKind(usual(parts.find((option) => option.id === event.target.value)));
              }}
              className={cn(TOUCH_FIELD, "cursor-pointer appearance-none pr-11 font-medium")}
            >
              <option value="" disabled>
                {t("stock.choosePart")}
              </option>
              {parts.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-4 size-5 text-muted-foreground" aria-hidden />
          </span>
        </label>

        <div className="flex flex-col gap-1.5">
          <span id="stock-kind" className="text-sm text-muted-foreground">
            {t("stock.kind")}
          </span>
          <div role="radiogroup" aria-labelledby="stock-kind" className="grid grid-cols-3 gap-1 rounded-[16px] bg-muted p-1">
            {KINDS.map((option) => {
              // An opening count is only ever the first entry (lib/stock.ts).
              const refused = option === "OPENING" && Boolean(part?.started);
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={kind === option}
                  disabled={refused}
                  onClick={() => {
                    setKind(option);
                    if (option !== "CORRECTION" && (whole ?? 0) < 0) setQuantity("");
                  }}
                  className={cn(
                    "h-[52px] rounded-[12px] px-2 text-[17px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    kind === option
                      ? "bg-foreground text-background"
                      : refused
                        ? "text-faint/50"
                        : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(`stock.pick.${option}`)}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-muted-foreground">{t(`stock.kindHint.${kind}`)}</p>
        </div>

        <div className="grid gap-[18px] sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="stock-quantity" className="text-sm text-muted-foreground">
              {t("stock.quantity")}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t("stock.less")}
                disabled={!correction && (whole ?? 0) <= 1}
                onClick={() => step(-1)}
                className={STEP_BUTTON}
              >
                <Minus className="size-6" aria-hidden />
              </button>
              <input
                id="stock-quantity"
                name="quantity"
                required
                inputMode="numeric"
                pattern="-?[0-9]+"
                autoComplete="off"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value.replace(correction ? /[^\d-]/g : /\D/g, ""))}
                className="h-14 w-full min-w-0 rounded-[14px] border-2 border-input bg-card text-center text-[26px] font-semibold tabular-nums outline-none focus-visible:border-primary"
              />
              <button type="button" aria-label={t("stock.more")} onClick={() => step(1)} className={STEP_BUTTON}>
                <Plus className="size-6" aria-hidden />
              </button>
            </div>
            {part && whole != null && whole !== 0 && (
              <p className="text-[15px] text-muted-foreground" aria-live="polite">
                {t.rich("stock.after", {
                  count: part.left + whole,
                  b: (chunks) => <span className="font-semibold text-foreground tabular-nums">{chunks}</span>,
                })}
              </p>
            )}
          </div>
          <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            {t("stock.day")}
            <input type="date" name="day" required defaultValue={today} max={today} className={cn(TOUCH_FIELD, "text-foreground")} />
          </label>
        </div>

        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {correction ? t("stock.reason") : t("stock.note")}
          <input
            name="note"
            maxLength={200}
            required={correction}
            autoComplete="off"
            placeholder={correction ? t("stock.notePlaceholder") : t("stock.noteIn")}
            className={cn(TOUCH_FIELD, "text-foreground placeholder:text-[17px] placeholder:text-faint")}
          />
        </label>

        <p className="flex items-center gap-2 border-t pt-3.5 text-sm text-muted-foreground">
          <Lock className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
          {t("stock.neverDeleted")}
        </p>
      </section>

      {state.error && (
        <p role="alert" className="rounded-[14px] bg-card px-4 py-3 font-medium text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="flex h-16 items-center justify-center rounded-[18px] fill-primary text-[19px] font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
      >
        {pending ? t("common.saving") : t("stock.save")}
      </button>
    </form>
  );
}
