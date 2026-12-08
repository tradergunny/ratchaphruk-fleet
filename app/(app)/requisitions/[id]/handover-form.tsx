"use client";

import { ArrowRight, Ban, PackageCheck, RotateCcw, Shuffle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PartPicker, QuantityStepper, type PartOption } from "../controls";
import { handOverAction, type HandoverState } from "./actions";

type Line = {
  id: string;
  partId: string | null;
  name: string;
  quantity: number;
  givenPartId: string | null;
  givenName: string | null;
  givenQuantity: number | null;
};

type Given = { partId: string | null; name: string; quantity: number; picking: boolean; query: string };

/**
 * The Storekeeper sets what is actually handed over (issue 18, decision 26):
 * each row starts as asked for, or as last handed over. A quantity can
 * change, a part can be swapped or a typed name matched to the Parts List,
 * and a part can be marked unavailable. What was asked for stays shown.
 */
export function HandoverForm({
  requisitionId,
  lines,
  parts,
  title,
}: {
  requisitionId: string;
  lines: Line[];
  parts: PartOption[];
  /** The card's heading, drawn by the page. */
  title: ReactNode;
}) {
  const t = useTranslations();
  const [given, setGiven] = useState<Record<string, Given>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.id,
        line.givenName != null && line.givenQuantity != null
          ? { partId: line.givenPartId, name: line.givenName, quantity: line.givenQuantity, picking: false, query: "" }
          : { partId: line.partId, name: line.name, quantity: line.quantity, picking: false, query: "" },
      ]),
    ),
  );
  const [state, setState] = useState<HandoverState>({});
  const [pending, startTransition] = useTransition();

  const update = (id: string, change: Partial<Given>) =>
    setGiven((all) => ({ ...all, [id]: { ...all[id]!, ...change } }));

  const submit = () =>
    startTransition(async () => {
      const result = await handOverAction(
        requisitionId,
        lines.map((line) => {
          const row = given[line.id]!;
          return { lineId: line.id, partId: row.partId, name: row.name, quantity: row.quantity };
        }),
      );
      // Handing over redirects and never returns here.
      setState(result ?? {});
    });

  return (
    <>
      <section className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-card sm:p-5">
        {title}
        <ol className="flex flex-col gap-2">
        {lines.map((line, index) => {
          const row = given[line.id]!;
          const unavailable = row.quantity === 0;
          const otherPart = row.partId !== line.partId || row.name !== line.name;
          return (
            <li key={line.id} className="flex flex-col gap-3 rounded-[16px] bg-muted p-3">
              <p className="flex flex-wrap items-baseline gap-x-2 text-muted-foreground">
                <span className="tabular-nums">{index + 1}.</span>
                {t("handover.askedFor", { name: line.name, quantity: line.quantity })}
                {line.partId == null && <span className="text-sm">({t("req.typed")})</span>}
              </p>

              {row.picking ? (
                <div className="flex flex-col gap-2">
                  <PartPicker
                    parts={parts}
                    query={row.query}
                    onQuery={(query) => update(line.id, { query })}
                    onPick={(partId, name) =>
                      update(line.id, { partId, name, picking: false, query: "", quantity: row.quantity || line.quantity })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 self-end px-4 text-base"
                    onClick={() => update(line.id, { picking: false, query: "" })}
                  >
                    <X className="size-5" aria-hidden />
                    {t("handover.cancel")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-lg font-semibold", unavailable && "text-muted-foreground line-through")}>
                      {row.name}
                    </p>
                    {otherPart && (
                      <p className="text-sm font-medium text-warn">
                        {line.partId == null && row.partId != null ? t("handover.matched") : t("handover.swapped")}
                      </p>
                    )}
                    {unavailable && <p className="text-sm font-medium text-bad">{t("handover.unavailable")}</p>}
                  </div>
                  {!unavailable && (
                    <QuantityStepper value={row.quantity} min={1} onChange={(quantity) => update(line.id, { quantity })} />
                  )}
                </div>
              )}

              {!row.picking && (
                <div className="flex flex-wrap justify-end gap-2">
                  {otherPart && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 px-4 text-base"
                      onClick={() => update(line.id, { partId: line.partId, name: line.name })}
                    >
                      <RotateCcw className="size-5" aria-hidden />
                      {t("handover.asAsked")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 px-4 text-base"
                    onClick={() => update(line.id, { picking: true })}
                  >
                    <Shuffle className="size-5" aria-hidden />
                    {line.partId == null ? t("handover.matchOrSwap") : t("handover.swap")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 px-4 text-base"
                    aria-pressed={unavailable}
                    onClick={() => update(line.id, { quantity: unavailable ? line.quantity : 0 })}
                  >
                    {unavailable ? (
                      <PackageCheck className="size-5" aria-hidden />
                    ) : (
                      <Ban className="size-5" aria-hidden />
                    )}
                    {unavailable ? t("handover.available") : t("handover.markUnavailable")}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
        </ol>
      </section>

      {state.error && (
        <p role="alert" className="px-2 text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      {/* The one job of this screen: full width, in reach at the bottom (DESIGN.md). */}
      <Button
        type="button"
        onClick={submit}
        disabled={pending || Object.values(given).some((row) => row.picking)}
        className="h-16 w-full rounded-card text-lg fill-primary shadow-card hover:brightness-105"
      >
        {pending ? t("handover.saving") : t("handover.handOver")}
        <ArrowRight className="size-6" aria-hidden />
      </Button>
    </>
  );
}
