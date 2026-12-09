"use client";

import { ChevronRight, Search, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { needsAttention, stockLevel } from "./stock-level";

/** A counted part on this Branch's shelf. Never a price. */
export type ShelfRow = { id: string; name: string; left: number; started: boolean };

const FILTER =
  "flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * What is on the shelf (DESIGN.md, the parts room): the search stays at the
 * top of the screen while the rows scroll, and narrows them as it is typed.
 * A row is the part and what is left; its state is written under the name
 * only when there is something to say. Tapping a row records stock for it.
 */
export function Shelf({ rows, recordHref }: { rows: ShelfRow[]; /** The recording screen; the part is added to it. */ recordHref: string }) {
  const t = useTranslations("stock");
  const [typed, setTyped] = useState("");
  const [onlyAttention, setOnlyAttention] = useState(false);

  const q = typed.trim().toLowerCase();
  const levels = rows.map((row) => ({ row, level: stockLevel(row) }));
  const attention = levels.filter(({ level }) => needsAttention(level)).length;
  const shown = levels.filter(
    ({ row, level }) => (!q || row.name.toLowerCase().includes(q)) && (!onlyAttention || needsAttention(level)),
  );

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2.5 bg-card px-4 py-2 sm:-mx-5 sm:px-5">
        <div role="search" className="flex h-14 items-center gap-3 rounded-[16px] border-2 border-transparent bg-muted px-4 transition-colors focus-within:border-primary focus-within:bg-card">
          <Search className="size-[22px] flex-none text-faint" aria-hidden />
          <input
            aria-label={t("search")}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={t("searchPlaceholder")}
            autoComplete="off"
            enterKeyHint="search"
            className="h-full w-full min-w-0 bg-transparent text-lg font-medium outline-none placeholder:text-[17px] placeholder:font-normal placeholder:text-faint"
          />
          {typed && (
            <button
              type="button"
              aria-label={t("clear")}
              onClick={() => setTyped("")}
              className="-mr-2.5 grid size-11 flex-none place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
        {attention > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={!onlyAttention}
              onClick={() => setOnlyAttention(false)}
              className={cn(FILTER, onlyAttention ? "bg-muted text-muted-foreground hover:text-foreground" : "bg-foreground text-background")}
            >
              {t("filterAll")}
            </button>
            <button
              type="button"
              aria-pressed={onlyAttention}
              onClick={() => setOnlyAttention(true)}
              className={cn(FILTER, onlyAttention ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}
            >
              {t("filterAttention")}
              <span className={cn("font-semibold tabular-nums", !onlyAttention && "text-warn")}>{attention}</span>
            </button>
          </div>
        )}
      </div>

      <p role="status" className="sr-only">
        {t("shownOf", { shown: shown.length, count: rows.length })}
      </p>
      {shown.length === 0 ? (
        <p className="px-2 py-6 text-center text-muted-foreground">{q ? t("noMatch", { q: typed.trim() }) : t("nothingLow")}</p>
      ) : (
        <ul className="divide-y">
          {shown.map(({ row, level }) => {
            const warn = needsAttention(level);
            return (
              <li key={row.id}>
                <Link
                  href={`${recordHref}&part=${row.id}`}
                  aria-label={t("recordFor", { name: row.name })}
                  className="flex min-h-[68px] items-center gap-3.5 rounded-[14px] py-2.5 pr-1 pl-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg leading-snug font-medium">{row.name}</span>
                    {warn && <span className="block text-sm font-medium text-warn">{t(`level.${level}`)}</span>}
                  </span>
                  {level === "notStarted" ? (
                    <span className="text-[15px] text-muted-foreground">{t("notStarted")}</span>
                  ) : (
                    <span className="whitespace-nowrap">
                      <span
                        data-testid="stock-left"
                        className={cn("text-2xl font-semibold tracking-[-0.01em] tabular-nums", warn && "text-warn")}
                      >
                        {row.left}
                      </span>
                      <span className="ml-1 text-sm text-muted-foreground">{t("unit")}</span>
                    </span>
                  )}
                  <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
