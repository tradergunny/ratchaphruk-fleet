"use client";

import { Minus, Pencil, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Controls shared by asking for parts (issue 17) and handing them over
 * (issue 18). Sized for the shared Tablet: big targets, used standing up.
 */

/** A part on the Parts List, by name only: no price reaches these screens. */
export type PartOption = { id: string; name: string };

const SUGGESTIONS = 6;
const MAX_QUANTITY = 999;
const TOUCH_INPUT =
  "h-14 w-full rounded-[14px] border border-input bg-card px-4 text-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

/** How many: minus, the number, plus. */
export function QuantityStepper({
  value,
  min,
  onChange,
}: {
  value: number;
  min: number;
  onChange: (value: number) => void;
}) {
  const t = useTranslations("req");
  return (
    <div className="flex items-center gap-1" role="group" aria-label={t("quantity")}>
      <Button
        type="button"
        variant="outline"
        className="size-12"
        aria-label={t("less")}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="size-5" aria-hidden />
      </Button>
      <input
        inputMode="numeric"
        aria-label={t("quantity")}
        value={value}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, "");
          onChange(Math.min(MAX_QUANTITY, Math.max(min, digits === "" ? min : Number(digits))));
        }}
        className="h-12 w-16 rounded-[12px] border border-input bg-card text-center text-lg tabular-nums"
      />
      <Button
        type="button"
        variant="outline"
        className="size-12"
        aria-label={t("more")}
        disabled={value >= MAX_QUANTITY}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-5" aria-hidden />
      </Button>
    </div>
  );
}

/** Pick a part by typing a few letters, or keep the typed name. */
export function PartPicker({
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
