"use client";

import { ArrowRight, ClipboardList, Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import type { FormState } from "@/components/blocks/action-form";
import { SectionTitle } from "@/components/blocks/section-title";
import { Button } from "@/components/ui/button";
import { createRequisitionAction } from "../actions";
import { PartPicker, QuantityStepper, type PartOption } from "../controls";

type Line = { key: number; partId: string | null; name: string | null; query: string; quantity: number };

let nextKey = 1;
const blank = (): Line => ({ key: nextKey++, partId: null, name: null, query: "", quantity: 1 });

/**
 * The parts asked for, one row each (issue 17): pick from the Parts List by
 * typing a few letters, or keep the typed name, and set how many. Sized for
 * the shared Tablet.
 */
export function RequisitionForm({ workItemId, parts }: { workItemId: string | null; parts: PartOption[] }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState<FormState, FormData>(createRequisitionAction, {});
  const [lines, setLines] = useState<Line[]>(() => [blank()]);

  const update = (key: number, change: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...change } : line)));
  const chosen = lines.filter((line) => line.name != null);
  const payload = JSON.stringify(
    chosen.map((line) => ({ partId: line.partId, name: line.name, quantity: line.quantity })),
  );

  return (
    <form action={action} className="flex flex-col gap-[18px]">
      <input type="hidden" name="workItemId" value={workItemId ?? ""} />
      <input type="hidden" name="lines" value={payload} />

      <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card sm:p-5">
        <SectionTitle icon={ClipboardList} title={t("req.asked")} count={chosen.length} />
      <ol className="flex flex-col gap-2">
        {lines.map((line, index) => (
          <li key={line.key} className="flex flex-col gap-2 rounded-[16px] bg-muted p-3">
            {line.name != null ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-6 text-right text-muted-foreground tabular-nums">{index + 1}.</span>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold">{line.name}</p>
                  {line.partId == null && <p className="text-sm text-muted-foreground">{t("req.typed")}</p>}
                </div>
                <QuantityStepper value={line.quantity} min={1} onChange={(quantity) => update(line.key, { quantity })} />
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 px-4 text-base"
                  onClick={() => update(line.key, { partId: null, name: null, query: "" })}
                >
                  <X className="size-5" aria-hidden />
                  {t("work.change")}
                </Button>
              </div>
            ) : (
              <PartPicker
                parts={parts}
                query={line.query}
                onQuery={(query) => update(line.key, { query })}
                onPick={(partId, name) => update(line.key, { partId, name })}
              />
            )}
            {lines.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                className="h-10 self-end px-3 text-muted-foreground"
                onClick={() => setLines((all) => all.filter((other) => other.key !== line.key))}
              >
                <Trash2 className="size-4" aria-hidden />
                {t("req.removeLine")}
              </Button>
            )}
          </li>
        ))}
      </ol>

      <Button
        type="button"
        variant="outline"
        className="h-14 self-start rounded-[14px] px-5 text-lg"
        onClick={() => setLines((all) => [...all, blank()])}
      >
        <Plus className="size-5" aria-hidden />
        {t("req.addLine")}
      </Button>
      </section>

      {state.error && (
        <p role="alert" className="px-2 text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || chosen.length === 0}
        className="h-16 w-full rounded-card text-lg fill-primary shadow-card hover:brightness-105"
      >
        {pending ? t("req.sending") : t("req.send")}
        <ArrowRight className="size-6" aria-hidden />
      </Button>
    </form>
  );
}
