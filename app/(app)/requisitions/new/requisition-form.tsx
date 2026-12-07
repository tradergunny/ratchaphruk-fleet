"use client";

import { Minus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import type { FormState } from "@/components/blocks/action-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createRequisitionAction } from "../actions";

/** A part on the Parts List, by name only: no price reaches this screen. */
export type PartOption = { id: string; name: string };

type Line = { key: number; partId: string | null; name: string | null; query: string; quantity: number };

const SUGGESTIONS = 6;
const TOUCH_INPUT =
  "h-14 w-full rounded-[14px] border border-input bg-card px-4 text-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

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
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="workItemId" value={workItemId ?? ""} />
      <input type="hidden" name="lines" value={payload} />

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
                <div className="flex items-center gap-1" role="group" aria-label={t("req.quantity")}>
                  <Button
                    type="button"
                    variant="outline"
                    className="size-12"
                    aria-label={t("req.less")}
                    disabled={line.quantity <= 1}
                    onClick={() => update(line.key, { quantity: line.quantity - 1 })}
                  >
                    <Minus className="size-5" aria-hidden />
                  </Button>
                  <input
                    inputMode="numeric"
                    aria-label={t("req.quantity")}
                    value={line.quantity}
                    onChange={(event) => {
                      const n = Number(event.target.value.replace(/\D/g, ""));
                      update(line.key, { quantity: Math.min(999, Math.max(1, n || 1)) });
                    }}
                    className="h-12 w-16 rounded-[12px] border border-input bg-card text-center text-lg tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="size-12"
                    aria-label={t("req.more")}
                    disabled={line.quantity >= 999}
                    onClick={() => update(line.key, { quantity: line.quantity + 1 })}
                  >
                    <Plus className="size-5" aria-hidden />
                  </Button>
                </div>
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

      {state.error && (
        <p role="alert" className="text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending || chosen.length === 0}
        className="h-14 self-end rounded-[14px] px-8 text-lg fill-primary hover:brightness-105"
      >
        {pending ? t("req.sending") : t("req.send")}
      </Button>
    </form>
  );
}

function PartPicker({
  parts,
  query,
  onQuery,
  onPick,
}: {
  parts: PartOption[];
  query: string;
  onQuery: (query: string) => void;
  onPick: (partId: string | null, name: string) => void;
}) {
  const t = useTranslations("req");
  const q = query.trim();
  const lower = q.toLowerCase();
  const matches = q ? parts.filter((part) => part.name.toLowerCase().includes(lower)).slice(0, SUGGESTIONS) : [];
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter picks the first match, or keeps the typed name.
            if (event.key !== "Enter" || !q) return;
            event.preventDefault();
            if (matches[0]) onPick(matches[0].id, matches[0].name);
            else onPick(null, q);
          }}
          placeholder={t("partSearch")}
          aria-label={t("partSearch")}
          autoComplete="off"
          className={cn(TOUCH_INPUT, "pl-12")}
        />
      </div>
      {q && (
        <ul className="flex flex-col gap-1.5">
          {matches.map((part) => (
            <li key={part.id}>
              <button
                type="button"
                onClick={() => onPick(part.id, part.name)}
                className="flex min-h-14 w-full items-center rounded-[14px] bg-card px-4 py-2 text-left text-lg ring-1 ring-border hover:bg-ground"
              >
                {part.name}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => onPick(null, q)}
              className="flex min-h-14 w-full items-center gap-3 rounded-[14px] bg-card px-4 py-2 text-left ring-1 ring-border hover:bg-ground"
            >
              <Pencil className="size-5 flex-none text-muted-foreground" aria-hidden />
              <span className="flex-1 text-lg">{t("typeFree", { text: q })}</span>
              {matches.length === 0 && <span className="text-sm text-muted-foreground">{t("typed")}</span>}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
