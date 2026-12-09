"use client";

import { ClipboardList, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import type { FormState } from "@/components/blocks/action-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addWorkAction, removeWorkAction, updateWorkAction } from "./actions";

/** A Repair Type the Mechanic can pick. */
export type Option = { id: string; name: string; group: string };

/** A piece of work as the panel shows it. */
export type Row = {
  id: string;
  title: string;
  note: string | null;
  repairTypeId: string | null;
  group: string | null;
  addedByName: string;
  /** This person may change or remove it. */
  mine: boolean;
  /** How many Parts Requisitions name it. */
  requisitions: number;
};

/** How many Repair Types a search suggests at once. */
const SUGGESTIONS = 6;

// Sized for a shared tablet used with dirty hands: big targets, big text.
const TOUCH_INPUT =
  "h-14 w-full rounded-[14px] border border-input bg-card px-4 text-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";
const TOUCH_BUTTON = "h-14 rounded-[14px] px-6 text-lg";

/**
 * The work on one Visit (issue 15): each piece with who added it, and a box
 * to add more by picking a Repair Type or typing. No price anywhere.
 */
export function WorkPanel({
  visitId,
  rows,
  options,
  canRecord,
  canRequest,
  requisitionsHref,
}: {
  visitId: string;
  rows: Row[];
  options: Option[];
  /** The Visit is open and this person records work. */
  canRecord: boolean;
  /** The Visit is open and this person asks the parts room for parts. */
  canRequest: boolean;
  /** Where this page lists the Visit's Parts Requisitions. */
  requisitionsHref: string;
}) {
  const t = useTranslations("work");
  const [editing, setEditing] = useState<string | null>(null);
  // Re-mounts the add box after each addition, so it starts empty.
  const [added, setAdded] = useState(0);

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 ? (
        <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) =>
            editing === row.id ? (
              <li key={row.id} className="rounded-[16px] bg-muted p-3">
                <WorkEditor
                  action={updateWorkAction.bind(null, visitId, row.id)}
                  options={options}
                  initial={row}
                  submitLabel={t("save")}
                  onDone={() => setEditing(null)}
                  onCancel={() => setEditing(null)}
                />
              </li>
            ) : (
              <WorkLine
                key={row.id}
                visitId={visitId}
                row={row}
                canChange={canRecord && row.mine}
                canRequest={canRequest}
                requisitionsHref={requisitionsHref}
                onEdit={() => setEditing(row.id)}
              />
            ),
          )}
        </ul>
      )}

      {canRecord && (
        <div className="rounded-[16px] bg-muted p-3">
          <WorkEditor
            key={added}
            action={addWorkAction.bind(null, visitId)}
            options={options}
            submitLabel={t("add")}
            onDone={() => setAdded((n) => n + 1)}
          />
        </div>
      )}
    </div>
  );
}

function WorkLine({
  visitId,
  row,
  canChange,
  canRequest,
  requisitionsHref,
  onEdit,
}: {
  visitId: string;
  row: Row;
  canChange: boolean;
  canRequest: boolean;
  requisitionsHref: string;
  onEdit: () => void;
}) {
  const t = useTranslations();
  const [confirming, setConfirming] = useState(false);
  const [state, remove, pending] = useActionState<FormState>(removeWorkAction.bind(null, visitId, row.id), {});

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[16px] bg-muted p-4">
      {/* On a phone the title has the row to itself; the buttons go under it. */}
      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        <p className="text-lg font-semibold">{row.title}</p>
        <p className="text-sm text-muted-foreground">
          {[row.group ?? t("work.typed"), t("work.by", { name: row.addedByName })].join(" · ")}
          {row.requisitions > 0 && (
            <>
              {" · "}
              <Link href={requisitionsHref} className="font-medium text-primary-lo hover:underline">
                {t("work.requisitions", { count: row.requisitions })}
              </Link>
            </>
          )}
        </p>
        {row.note && <p className="mt-1">{row.note}</p>}
      </div>
      {canChange && (
        <div className="flex gap-2">
          {confirming ? (
            <>
              <Button type="button" variant="outline" className="h-12 px-4 text-base" onClick={() => setConfirming(false)}>
                {t("common.cancel")}
              </Button>
              <form action={remove}>
                <Button type="submit" variant="destructive" disabled={pending} className="h-12 px-4 text-base">
                  {t("work.confirmRemove")}
                </Button>
              </form>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" className="h-12 px-4 text-base" onClick={onEdit}>
                <Pencil className="size-5" aria-hidden />
                {t("work.edit")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-12 px-4 text-base"
                onClick={() => setConfirming(true)}
              >
                <Trash2 className="size-5" aria-hidden />
                {t("work.remove")}
              </Button>
            </>
          )}
        </div>
      )}
      {/* The Mechanic's next step on this work: a bar across the row, easy to hit with dirty hands. */}
      {canRequest && !confirming && (
        <Link
          href={`/requisitions/new?work=${row.id}`}
          className="flex h-16 basis-full items-center justify-center gap-2.5 rounded-[14px] fill-primary text-xl font-medium hover:brightness-105"
        >
          <ClipboardList className="size-6" aria-hidden />
          {t("req.new")}
        </Link>
      )}
      {state.error && (
        <p role="alert" className="basis-full text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </li>
  );
}

/**
 * Pick a Repair Type by typing a few letters, or keep what was typed when
 * nothing fits; then an optional note.
 */
export function WorkEditor({
  action,
  options,
  initial,
  submitLabel,
  onDone,
  onCancel,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  options: Option[];
  initial?: Row;
  submitLabel: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const [query, setQuery] = useState("");
  // Existing work keeps its Repair Type even when that type is no longer
  // offered, under the name it was recorded with.
  const [picked, setPicked] = useState<Option | null>(
    initial?.repairTypeId
      ? { id: initial.repairTypeId, name: initial.title, group: initial.group ?? "" }
      : null,
  );
  // Freely typed work, once the Mechanic chose to keep their own words.
  const [typed, setTyped] = useState<string | null>(initial && !initial.repairTypeId ? initial.title : null);
  const [note, setNote] = useState(initial?.note ?? "");

  // Once per success: onDone is a new function on every render.
  const handled = useRef<FormState | null>(null);
  useEffect(() => {
    if (!state.ok || handled.current === state) return;
    handled.current = state;
    onDone();
  }, [state, onDone]);

  const q = query.trim();
  const matches = q
    ? options.filter((option) => option.name.includes(q) || option.group.includes(q)).slice(0, SUGGESTIONS)
    : [];
  const chosen = picked != null || typed != null;
  // After "change", the search box comes back: put the cursor in it.
  const refocus = useRef(false);
  const clear = () => {
    setPicked(null);
    setTyped(null);
    setQuery("");
    refocus.current = true;
  };

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="repairTypeId" value={picked?.id ?? ""} />
      <input type="hidden" name="text" value={typed ?? ""} />

      {chosen ? (
        <div className="flex items-center gap-3 rounded-[14px] bg-card px-4 py-3 ring-1 ring-border">
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold">{picked?.name ?? typed}</p>
            <p className="text-sm text-muted-foreground">{picked?.group ?? t("work.typed")}</p>
          </div>
          <Button type="button" variant="outline" className="h-12 px-4 text-base" onClick={clear}>
            <X className="size-5" aria-hidden />
            {t("work.change")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="relative">
            <Plus className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              ref={(input) => {
                if (input && refocus.current) {
                  refocus.current = false;
                  input.focus();
                }
              }}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter picks the first suggestion, or keeps the typed words.
                if (event.key !== "Enter" || !q) return;
                event.preventDefault();
                if (matches[0]) setPicked(matches[0]);
                else setTyped(q);
              }}
              placeholder={t("work.search")}
              aria-label={t("work.searchLabel")}
              autoComplete="off"
              className={cn(TOUCH_INPUT, "pl-12")}
            />
          </div>
          {q && (
            <ul className="flex flex-col gap-1.5" aria-label={t("work.searchLabel")}>
              {matches.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => setPicked(option)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-[14px] bg-card px-4 py-2 text-left ring-1 ring-border hover:bg-ground"
                  >
                    <span className="flex-1 text-lg">{option.name}</span>
                    <span className="text-sm text-muted-foreground">{option.group}</span>
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => setTyped(q)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-[14px] bg-card px-4 py-2 text-left ring-1 ring-border hover:bg-ground"
                >
                  <Pencil className="size-5 flex-none text-muted-foreground" aria-hidden />
                  <span className="flex-1 text-lg">{t("work.typeFree", { text: q })}</span>
                  <span className="text-sm text-muted-foreground">
                    {matches.length === 0 ? t("work.noMatch") : t("work.typeFreeHint")}
                  </span>
                </button>
              </li>
            </ul>
          )}
        </div>
      )}

      {chosen && (
        <>
          <label className="flex flex-col gap-1 font-medium">
            {t("work.note")}
            <input
              name="note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("work.notePlaceholder")}
              autoComplete="off"
              className={cn(TOUCH_INPUT, "font-normal")}
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            {onCancel && (
              <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onCancel}>
                {t("common.cancel")}
              </Button>
            )}
            <Button type="submit" disabled={pending} className={cn(TOUCH_BUTTON, "fill-primary hover:brightness-105")}>
              {pending ? t("common.saving") : submitLabel}
            </Button>
          </div>
        </>
      )}
      {!chosen && onCancel && (
        <Button type="button" variant="outline" className={cn(TOUCH_BUTTON, "self-end")} onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      )}

      {state.error && (
        <p role="alert" className="text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  );
}
