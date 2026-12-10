"use client";

import { ArrowRight, History, Package, Pencil, Plus, Search, X } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import type { FormAction, FormState } from "@/components/blocks/action-form";
import { EmptyState } from "@/components/blocks/empty-state";
import { formatBaht, satangToBahtInput } from "@/lib/money";
import type { BranchStock } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { needsAttention, stockLevel } from "../stock/stock-level";
import { addPartAction, setCountedAction, updatePartAction } from "./actions";

/** A part as the table shows it. No price for someone who never sees one (lib/access.ts). */
export type PartRow = {
  id: string;
  name: string;
  priceSatang?: number | null;
  counted: boolean;
  /** What is left at each Branch this person can see; empty when not counted. */
  stock: BranchStock[];
};

/** More Branches than this and their shelves stack in one column instead of one column each. */
const MAX_BRANCH_COLUMNS = 4;

const BOX =
  "h-11 w-full rounded-[12px] border border-input bg-card px-3 text-base font-medium text-foreground outline-none placeholder:font-normal placeholder:text-faint focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";
const FILLED = "fill-primary hover:brightness-105";
const QUIET_BUTTON =
  "flex h-11 flex-none items-center gap-2 rounded-[12px] px-3.5 text-[15px] font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60";

/**
 * The Parts List as one table (DESIGN.md, the parts room): the search and
 * the column heads stay at the top while the rows scroll; the name at the
 * left, what is left and the price at the right in tabular figures. A
 * Manager opens a row in place to change it. One filled blue at a time:
 * เพิ่มอะไหล่ at rest, or the open form's own button.
 */
export function PartsList({
  parts,
  branches,
  q,
  limited,
  canManage,
  canRecord,
}: {
  parts: PartRow[];
  /** The Branches whose shelves this person sees, in the order of each part's stock. */
  branches: { id: string; name: string }[];
  /** What the list was searched for. */
  q: string;
  /** The list was cut at the search limit. */
  limited: number | null;
  canManage: boolean;
  canRecord: boolean;
}) {
  const t = useTranslations("parts");
  // What is open: nothing, the add form, or one part's row.
  const [open, setOpen] = useState<"add" | string | null>(null);
  const showPrice = parts.some((part) => part.priceSatang != null);
  const showStock = parts.some((part) => part.counted);
  const columns = showStock && branches.length <= MAX_BRANCH_COLUMNS ? branches : null;
  const template = [
    "minmax(0,1fr)",
    ...(showStock ? (columns ? columns.map(() => "124px") : ["176px"]) : []),
    ...(showPrice ? ["116px"] : []),
    ...(canManage ? ["44px"] : []),
  ].join(" ");
  // Below 640px: the name, the price and the pencil; the shelves go under the name.
  const narrow = ["minmax(0,1fr)", ...(showPrice ? ["auto"] : []), ...(canManage ? ["44px"] : [])].join(" ");
  const grid = "grid grid-cols-(--cols-narrow) items-center gap-x-4 px-2 sm:grid-cols-(--cols)";

  return (
    <div style={{ "--cols": template, "--cols-narrow": narrow } as CSSProperties} className="mx-auto flex w-full max-w-[940px] flex-1 flex-col gap-[18px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        {/* สต็อก is not in the menu of whoever sees this page (lib/nav.ts): its history is reached from here. */}
        {canRecord && (
          <Link
            href="/stock?view=history"
            className="flex h-[46px] flex-none items-center gap-2 rounded-[14px] bg-card px-4 font-medium outline-none hover:bg-card/70 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <History className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {t("stockHistory")}
          </Link>
        )}
        {canManage && (
          <button
            type="button"
            aria-expanded={open === "add"}
            onClick={() => setOpen(open === "add" ? null : "add")}
            className={cn(
              "flex h-[46px] flex-none items-center gap-2 rounded-[14px] px-5 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              open ? "bg-card hover:bg-muted" : FILLED,
            )}
          >
            <Plus className="size-[18px]" aria-hidden />
            {t("add")}
          </button>
        )}
      </div>

      {parts.length === 0 && !q && open !== "add" ? (
        <EmptyState icon={Package} title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <section className="flex flex-col rounded-card bg-card pb-2 shadow-card">
          <div className="sticky top-0 z-10 flex flex-col gap-3.5 rounded-t-card bg-card px-4 pt-4">
            <SearchBox q={q} />
            {parts.length > 0 && (
              <div aria-hidden className={cn(grid, "border-b pb-2 text-[13px] text-muted-foreground max-sm:hidden")}>
                <span>{t("colPart")}</span>
                {showStock &&
                  (columns ? (
                    columns.map((branch) => (
                      <span key={branch.id} className="truncate text-right">
                        {columns.length > 1 ? t("leftAt", { branch: branch.name }) : t("left")}
                      </span>
                    ))
                  ) : (
                    <span className="text-right">{t("left")}</span>
                  ))}
                {showPrice && <span className="text-right">{t("colPrice")}</span>}
                {canManage && <span />}
              </div>
            )}
          </div>

          <div className="flex flex-col px-4">
            {open === "add" && (
              <Panel className="mt-2">
                <PartForm
                  action={addPartAction}
                  submitLabel={t("add")}
                  onCancel={() => setOpen(null)}
                  // Stays open for the next part: a new list is typed in one go.
                  keepOpen
                />
              </Panel>
            )}

            {parts.length === 0 ? (
              q && (
                <p className="px-2 py-8 text-center text-muted-foreground" role="status">
                  {t("noMatch", { q })}
                </p>
              )
            ) : (
              <>
                <ul>
                  {parts.map((part) =>
                    open === part.id ? (
                      <li key={part.id} className="border-b py-2 last:border-b-0">
                        <Panel>
                          <PartForm
                            action={updatePartAction}
                            part={part}
                            submitLabel={t("save")}
                            onCancel={() => setOpen(null)}
                            onDone={() => setOpen(null)}
                          />
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
                            <CountedSwitch part={part} />
                            <p className="min-w-0 flex-1 text-sm text-muted-foreground">{t("countHint")}</p>
                            {part.counted && canRecord && (
                              <Link
                                href={`/stock?view=record&part=${part.id}`}
                                className="flex min-h-11 items-center gap-1 text-[15px] font-medium text-primary-lo hover:underline"
                              >
                                {t("stockLink")}
                                <ArrowRight className="size-4" aria-hidden />
                              </Link>
                            )}
                          </div>
                        </Panel>
                      </li>
                    ) : (
                      <li key={part.id} className={cn(grid, "min-h-12 border-b py-0.5 last:border-b-0")}>
                        <span className="min-w-0 font-medium">
                          <Marked text={part.name} q={q} />
                        </span>
                        {showStock &&
                          (columns ? (
                            columns.map((branch) => (
                              <StockCell
                                key={branch.id}
                                part={part}
                                stock={part.stock.find((s) => s.branchId === branch.id)}
                                // Below 640px the shelves go under the name, each with its Branch.
                                label={columns.length > 1 ? branch.name : t("left")}
                              />
                            ))
                          ) : (
                            <span className="flex flex-col max-sm:order-last max-sm:col-span-full">
                              {part.counted ? (
                                branches.map((branch) => (
                                  <StockCell
                                    key={branch.id}
                                    part={part}
                                    stock={part.stock.find((s) => s.branchId === branch.id)}
                                    label={branch.name}
                                    stacked
                                  />
                                ))
                              ) : (
                                <StockCell part={part} stock={undefined} label="" stacked />
                              )}
                            </span>
                          ))}
                        {showPrice && (
                          <span className="text-right tabular-nums max-sm:col-start-2 max-sm:row-start-1">
                            {part.priceSatang == null ? "-" : formatBaht(part.priceSatang)}
                          </span>
                        )}
                        {canManage && (
                          <button
                            type="button"
                            aria-label={t("editOf", { name: part.name })}
                            onClick={() => setOpen(part.id)}
                            className="grid size-11 flex-none place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:-col-start-2 max-sm:row-start-1"
                          >
                            <Pencil className="size-[18px]" strokeWidth={1.75} aria-hidden />
                          </button>
                        )}
                      </li>
                    ),
                  )}
                </ul>
                <p role="status" className={cn("px-2 pt-3 pb-2 text-sm", limited ? "text-warn" : "text-muted-foreground")}>
                  {limited ? t("tooMany", { count: limited }) : t("count", { count: parts.length })}
                </p>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

/** The search box: the list follows the typing through the address (?q=). Without JavaScript it is an ordinary form. */
function SearchBox({ q }: { q: string }) {
  const t = useTranslations("parts");
  const router = useRouter();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const shown = useRef(q);

  useEffect(() => {
    if (value === shown.current) return;
    const timer = setTimeout(() => {
      shown.current = value;
      const query = value.trim();
      startTransition(() => {
        router.replace(query ? `/parts?q=${encodeURIComponent(query)}` : "/parts", { scroll: false });
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [value, router]);

  return (
    <Form action="/parts" role="search">
      <div className="flex h-[52px] items-center gap-3 rounded-[16px] border-2 border-transparent bg-muted px-4 transition-colors focus-within:border-primary focus-within:bg-card">
        <Search className={cn("size-5 flex-none", pending ? "animate-pulse text-primary" : "text-faint")} aria-hidden />
        <input
          name="q"
          aria-label={t("search")}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("searchPlaceholder")}
          autoComplete="off"
          autoFocus
          enterKeyHint="search"
          className="h-full w-full min-w-0 bg-transparent text-[17px] font-medium outline-none placeholder:font-normal placeholder:text-faint"
        />
        {value && (
          <button
            type="button"
            aria-label={t("clear")}
            onClick={() => setValue("")}
            className="-mr-2.5 grid size-11 flex-none place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
    </Form>
  );
}

/** A name with what was searched for marked in it. */
function Marked({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-inherit shadow-[inset_0_-2px_0_var(--primary)]">
        {text.slice(at, at + q.length)}
      </mark>
      {text.slice(at + q.length)}
    </>
  );
}

/**
 * What is left of a part at one Branch, right-aligned so the figures line up
 * down the column. A low, empty or overdrawn shelf is the figure in the
 * warning colour with the word before it; a part not counted is a dash.
 */
function StockCell({
  part,
  stock,
  label,
  stacked = false,
}: {
  part: PartRow;
  stock: BranchStock | undefined;
  /** The Branch (or "left"), shown where the column head is not. */
  label: string;
  stacked?: boolean;
}) {
  const t = useTranslations("parts");
  const level = stockLevel(stock);
  const warn = needsAttention(level);
  const place = cn(
    "flex items-baseline justify-end gap-2 text-right",
    !stacked && "max-sm:order-last max-sm:col-span-full max-sm:justify-start",
  );
  if (!part.counted) {
    return (
      <span className={cn(place, "text-faint/60", !stacked && "max-sm:hidden")}>
        <span aria-hidden>–</span>
        <span className="sr-only">{t("notCounted")}</span>
      </span>
    );
  }
  return (
    <span className={place}>
      {label && <span className={cn("text-[13px] text-muted-foreground", !stacked && "sm:hidden")}>{label}</span>}
      {level === "notStarted" ? (
        <span className="text-[13px] text-muted-foreground">{t("notStarted")}</span>
      ) : (
        <>
          {warn && <span className="text-[13px] font-medium text-warn">{t(`level.${level}`)}</span>}
          <span className={cn("tabular-nums", warn ? "font-semibold text-warn" : "font-medium")}>{stock!.left}</span>
        </>
      )}
    </span>
  );
}

/** A form opened in place, across the row, on Soft Grey. */
function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col gap-3 rounded-[16px] bg-muted px-4 py-3.5", className)}>{children}</div>;
}

/** A part's name and price: to add one, or to change one in its row. Its button is the view's filled blue while it is open. */
function PartForm({
  action,
  part,
  submitLabel,
  keepOpen = false,
  onCancel,
  onDone,
}: {
  action: FormAction;
  part?: PartRow;
  submitLabel: string;
  /** Clear the form after saving instead of closing it. */
  keepOpen?: boolean;
  onCancel: () => void;
  onDone?: () => void;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const form = useRef<HTMLFormElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const sent = useRef("");
  const [added, setAdded] = useState("");

  useEffect(() => {
    if (!state.ok) return;
    if (!keepOpen) return onDone?.();
    form.current?.reset();
    setAdded(sent.current);
    name.current?.focus();
  }, [state, keepOpen, onDone]);

  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={(event) => {
        sent.current = String(new FormData(event.currentTarget).get("name") ?? "").trim();
      }}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
      className="flex flex-wrap items-end gap-2.5"
    >
      {part && <input type="hidden" name="partId" value={part.id} />}
      <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-muted-foreground">
        {t("parts.name")}
        <input
          ref={name}
          name="name"
          required
          maxLength={120}
          autoFocus
          autoComplete="off"
          defaultValue={part?.name}
          placeholder={t("parts.namePlaceholder")}
          className={BOX}
        />
      </label>
      <label className="flex w-36 flex-col gap-1 text-sm text-muted-foreground">
        {t("parts.price")}
        <input
          name="price"
          required
          inputMode="decimal"
          autoComplete="off"
          defaultValue={part?.priceSatang == null ? undefined : satangToBahtInput(part.priceSatang)}
          placeholder={t("parts.pricePlaceholder")}
          className={cn(BOX, "text-right tabular-nums")}
        />
      </label>
      <button type="submit" disabled={pending} className={cn(QUIET_BUTTON, FILLED, "px-5")}>
        {pending ? t("common.saving") : submitLabel}
      </button>
      <button type="button" onClick={onCancel} className={cn(QUIET_BUTTON, "text-muted-foreground hover:text-foreground")}>
        {t("common.cancel")}
      </button>
      {state.error ? (
        <p role="alert" className="basis-full text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      ) : (
        added &&
        state.ok && (
          <p role="status" className="basis-full text-sm text-ok">
            {t("parts.added", { name: added })}
          </p>
        )
      )}
    </form>
  );
}

/** Whether the part's stock is counted (issue 61): a Manager's choice, one quiet button. */
function CountedSwitch({ part }: { part: PartRow }) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(setCountedAction, {});
  return (
    <form action={formAction} className="contents">
      <input type="hidden" name="partId" value={part.id} />
      <input type="hidden" name="counted" value={part.counted ? "0" : "1"} />
      <button type="submit" disabled={pending} className={cn(QUIET_BUTTON, "bg-card hover:bg-background")}>
        {pending ? t("common.saving") : part.counted ? t("parts.countOff") : t("parts.countOn")}
      </button>
      {state.error && (
        <p role="alert" className="basis-full text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}
