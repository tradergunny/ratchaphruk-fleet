"use client";

import { AlertTriangle, ArrowDown, ChevronDown, CircleSlash, Lock, Pencil, Printer, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import type { FormState } from "@/components/blocks/action-form";
import { Button } from "@/components/ui/button";
import type { BillWork } from "@/lib/closing";
import type { Payer } from "@/lib/generated/prisma/enums";
import { formatBaht, satangToBahtInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  addWorkAction,
  closeVisitAction,
  removeWorkAction,
  setPartPayerAction,
  setWorkPayerAction,
  setWorkPriceAction,
  updateWorkAction,
  type ClosingState,
} from "./actions";
import { ReasonForm, type Waiting } from "./bill-panel";
import { WorkEditor, type Option, type Row } from "./work-panel";

const PAYERS: Payer[] = ["CONTRACT_HOLDER", "COOPERATIVE"];

/** One piece of work with its charge. No charge for someone who sees no prices. */
export type Job = Row & { charge: BillWork | null };

/** The Visit's totals, as the bill stands. */
export type Totals = { owedSatang: number; cooperativeSatang: number; unpricedParts: number };

/** A closed Visit, as the sheet reads it. */
export type Closed = {
  /** Who closed it and when. */
  line: string;
  /** Why the car left without a repair, when it did. */
  noRepair: string | null;
  /** The Repair Bill's page, for someone who prints it. */
  billHref: string | null;
  /** Nothing for the Contract Holder to pay: the bill need not be printed. */
  billOptional: string | null;
  canReopen: boolean;
  /** Each time it was reopened, as one line. */
  reopenings: string[];
};

// Three columns shared by the heading, the work and its parts.
const COLS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 sm:grid-cols-[minmax(0,1fr)_148px_116px]";
const ICON_BUTTON =
  "grid size-11 flex-none place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * A Visit as one job sheet (DESIGN.md, the Job Sheet): each piece of work is
 * a row with who pays and its price, and the parts signed for sit under it.
 * Parts still in the parts room are one line, not a state on every row. The
 * total and the one filled action stay at the foot. Read-only once closed.
 */
export function JobSheet({
  visitId,
  jobs,
  options,
  canRecord,
  canPrice,
  totals,
  waiting,
  pendingParts,
  closed,
  children,
}: {
  visitId: string;
  jobs: Job[];
  options: Option[];
  /** The Visit is open and this person records work. */
  canRecord: boolean;
  /** The Visit is open and this person prices and closes it. */
  canPrice: boolean;
  totals: Totals | null;
  /** Requisitions not yet signed for: their parts are not on the bill. */
  waiting: Waiting[];
  /** How many parts those requisitions ask for. */
  pendingParts: number;
  closed: Closed | null;
  /** The Visit's requisitions and photos, under the list. */
  children: ReactNode;
}) {
  const t = useTranslations();
  const [editing, setEditing] = useState<string | null>(null);
  // Re-mounts the add box after each addition, so it starts empty.
  const [added, setAdded] = useState(0);
  const priced = totals != null;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-5 px-5 pt-5 pb-6 sm:px-8">
        <div>
          {jobs.length > 0 && priced && (
            <div aria-hidden className={cn(COLS, "border-b pb-2 text-[13px] text-muted-foreground max-sm:hidden")}>
              <span>{t("closing.sheetWork")}</span>
              <span>{t("closing.payer")}</span>
              <span className="text-right">{t("closing.priceCol")}</span>
            </div>
          )}
          {jobs.length === 0 ? (
            !closed && <p className="rounded-[14px] bg-muted px-4 py-4 text-muted-foreground">{t("work.empty")}</p>
          ) : (
            <ol>
              {jobs.map((job) =>
                editing === job.id ? (
                  <li key={job.id} className="border-b py-3.5">
                    <div className="rounded-[16px] bg-muted p-3">
                      <WorkEditor
                        action={updateWorkAction.bind(null, visitId, job.id)}
                        options={options}
                        initial={job}
                        submitLabel={t("work.save")}
                        onDone={() => setEditing(null)}
                        onCancel={() => setEditing(null)}
                      />
                    </div>
                  </li>
                ) : (
                  <JobRow
                    key={job.id}
                    visitId={visitId}
                    job={job}
                    canChange={canRecord && job.mine}
                    canPrice={canPrice}
                    onEdit={() => setEditing(job.id)}
                  />
                ),
              )}
            </ol>
          )}
        </div>

        {canRecord && (
          <div className="rounded-[16px] bg-muted p-3">
            <WorkEditor
              key={added}
              action={addWorkAction.bind(null, visitId)}
              options={options}
              submitLabel={t("work.add")}
              onDone={() => setAdded((n) => n + 1)}
            />
          </div>
        )}

        {totals && totals.unpricedParts > 0 && (
          <p className="text-warn">{t("closing.unpricedParts", { count: totals.unpricedParts })}</p>
        )}

        {/* What is still in the parts room, once: it is not on the bill yet. */}
        {!closed && pendingParts > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-warn/10 px-4 py-3 font-medium text-warn">
            <AlertTriangle className="size-5 flex-none" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0 flex-1">{t("closing.pendingParts", { count: pendingParts })}</span>
            {/* Scrolls within the sheet: a link would add a step to the way back. */}
            <button
              type="button"
              onClick={() => document.getElementById("requisitions")?.scrollIntoView({ behavior: "smooth" })}
              className="flex min-h-11 items-center gap-1 underline underline-offset-4"
            >
              {t("closing.seeRequisitions")}
              <ArrowDown className="size-4" aria-hidden />
            </button>
          </p>
        )}

        {/* A car that leaves with nothing done: rare, so it waits behind a quiet line. */}
        {canPrice && jobs.length === 0 && (
          <details className="group/none rounded-[16px] open:bg-muted open:p-4">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-medium text-muted-foreground marker:hidden hover:text-foreground [&::-webkit-details-marker]:hidden">
              <CircleSlash className="size-[18px]" strokeWidth={1.75} aria-hidden />
              {t("closing.noRepairTitle")}
            </summary>
            <div className="mt-2 flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{t("closing.noRepairHint")}</p>
              <ReasonForm visitId={visitId} kind="noRepair" />
            </div>
          </details>
        )}

        {closed && (
          <div className="flex flex-col gap-1.5 text-muted-foreground">
            <p className="flex items-center gap-2">
              <Lock className="size-[18px] flex-none" strokeWidth={1.75} aria-hidden />
              {closed.line}
            </p>
            {closed.noRepair && <p className="text-lg text-foreground">{closed.noRepair}</p>}
            {closed.reopenings.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm">
                {closed.reopenings.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <RotateCcw className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {children}
      </div>

      {totals && (jobs.length > 0 || closed) && (
        <Foot visitId={visitId} totals={totals} waiting={waiting} canPrice={canPrice} closed={closed} />
      )}
    </div>
  );
}

function JobRow({
  visitId,
  job,
  canChange,
  canPrice,
  onEdit,
}: {
  visitId: string;
  job: Job;
  canChange: boolean;
  canPrice: boolean;
  onEdit: () => void;
}) {
  const t = useTranslations();
  const charge = job.charge;
  const [confirming, setConfirming] = useState(false);
  const [removed, remove, removing] = useActionState<FormState>(removeWorkAction.bind(null, visitId, job.id), {});
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ClosingState["error"]>();
  const run = (action: () => Promise<ClosingState>) =>
    startTransition(async () => {
      const result = await action();
      setError(result.error);
    });

  return (
    <li className="flex flex-col gap-2 border-b py-3.5">
      <div className={COLS}>
        <div className="flex min-w-0 items-start gap-1 max-sm:col-span-2">
          <div className="min-w-0 flex-1">
            <p className="text-[17px] leading-snug font-semibold">{job.title}</p>
            <p className="text-sm text-muted-foreground">
              {[job.group ?? t("work.typed"), job.addedByName].join(" · ")}
            </p>
            {job.note && <p className="mt-0.5">{job.note}</p>}
            {charge && canPrice && charge.suggested && (
              <p className="text-sm text-muted-foreground">{t("closing.suggested")}</p>
            )}
            {charge && charge.priceSatang == null && <p className="text-sm font-medium text-warn">{t("closing.noPrice")}</p>}
            {charge?.changed && (
              <p className="text-sm text-muted-foreground">
                {t("closing.changed", {
                  from: charge.changed.fromSatang == null ? "-" : formatBaht(charge.changed.fromSatang),
                  name: charge.changed.byName,
                })}
              </p>
            )}
          </div>
          {canChange &&
            (confirming ? (
              <div className="flex flex-none items-center gap-2">
                <Button type="button" variant="ghost" className="h-11 px-3 text-[15px]" onClick={() => setConfirming(false)}>
                  {t("common.cancel")}
                </Button>
                <form action={remove}>
                  <Button type="submit" variant="destructive" disabled={removing} className="h-11 px-3 text-[15px]">
                    {t("work.confirmRemove")}
                  </Button>
                </form>
              </div>
            ) : (
              <div className="flex flex-none">
                <button type="button" aria-label={t("work.editOf", { title: job.title })} onClick={onEdit} className={ICON_BUTTON}>
                  <Pencil className="size-[18px]" strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={t("work.removeOf", { title: job.title })}
                  onClick={() => setConfirming(true)}
                  className={ICON_BUTTON}
                >
                  <Trash2 className="size-[18px]" strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            ))}
        </div>

        {charge &&
          (canPrice ? (
            <>
              <PayerSelect
                label={t("closing.payerOf", { title: job.title })}
                value={charge.payer}
                disabled={busy}
                onChange={(payer) => run(() => setWorkPayerAction(visitId, job.id, payer))}
              />
              <PriceBox
                // A price saved elsewhere (or the suggestion) replaces what the box shows.
                key={charge.priceSatang ?? "none"}
                label={t("closing.priceOf", { title: job.title })}
                placeholder={t("closing.price")}
                shown={charge.priceSatang == null ? "" : satangToBahtInput(charge.priceSatang)}
                disabled={busy}
                onSave={(price) => run(() => setWorkPriceAction(visitId, job.id, price))}
              />
            </>
          ) : (
            <>
              <span className={charge.payer === "COOPERATIVE" ? "font-medium" : "text-muted-foreground"}>
                {t(`closing.${charge.payer}`)}
              </span>
              <span className={cn("text-right tabular-nums", charge.payer === "COOPERATIVE" && "text-muted-foreground")}>
                {charge.priceSatang == null ? "-" : formatBaht(charge.priceSatang)}
              </span>
            </>
          ))}
      </div>

      {charge?.parts.map((part) => (
        <div key={part.lineId} className={cn(COLS, "text-[15px]")}>
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 pl-5 max-sm:col-span-2">
            {t("closing.partLine", { name: part.name, quantity: part.quantity })}
            <span className={cn("text-[13px]", part.unitSatang == null ? "text-warn" : "text-muted-foreground")}>
              {part.unitSatang == null ? t("closing.notOnList") : t("closing.unit", { price: formatBaht(part.unitSatang) })}
            </span>
          </p>
          {canPrice ? (
            <PayerSelect
              quiet
              own={part.ownPayer}
              label={t("closing.payerOf", { title: part.name })}
              value={part.payer}
              disabled={busy}
              onChange={(payer) => run(() => setPartPayerAction(visitId, part.lineId, payer))}
            />
          ) : (
            // Named only when it differs from the work it belongs to.
            <span className="text-sm font-medium">{part.ownPayer ? t(`closing.${part.payer}`) : ""}</span>
          )}
          <span className={cn("text-right tabular-nums", part.payer === "COOPERATIVE" && "text-muted-foreground")}>
            {part.totalSatang == null ? "-" : formatBaht(part.totalSatang)}
          </span>
        </div>
      ))}

      {(error || removed.error) && (
        <p role="alert" className="text-bad">
          {t(`errors.${error ?? removed.error}`)}
        </p>
      )}
    </li>
  );
}

/** Who pays. The Contract Holder is the usual case, so only the Cooperative stands out. */
function PayerSelect({
  label,
  value,
  disabled,
  quiet,
  own,
  onChange,
}: {
  label: string;
  value: Payer;
  disabled: boolean;
  /** A part's: it follows its work unless set apart. */
  quiet?: boolean;
  /** A part whose Payer was set apart from its work. */
  own?: boolean;
  onChange: (payer: Payer) => void;
}) {
  const t = useTranslations("closing");
  const coop = value === "COOPERATIVE";
  return (
    <span
      className={cn(
        "relative flex items-center rounded-[12px] font-medium",
        quiet
          ? cn("h-10 text-sm", own ? "text-foreground" : "text-muted-foreground")
          : cn("h-11 text-[15px]", coop ? "bg-card ring-[1.5px] ring-foreground ring-inset" : "bg-muted"),
      )}
    >
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as Payer)}
        className={cn(
          "h-full w-full cursor-pointer appearance-none rounded-[12px] bg-transparent pr-8 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default",
          quiet ? "pl-0" : "pl-3",
        )}
      >
        {PAYERS.map((payer) => (
          <option key={payer} value={payer}>
            {t(payer)}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-muted-foreground" aria-hidden />
    </span>
  );
}

/** A price to type. It saves on Enter or on leaving the box, and only when changed. */
function PriceBox({
  label,
  placeholder,
  shown,
  disabled,
  onSave,
}: {
  label: string;
  placeholder: string;
  shown: string;
  disabled: boolean;
  onSave: (price: string) => void;
}) {
  const [price, setPrice] = useState(shown);
  const save = () => {
    if (price.trim() !== shown) onSave(price);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <input
        inputMode="decimal"
        aria-label={label}
        placeholder={placeholder}
        value={price}
        disabled={disabled}
        onChange={(event) => setPrice(event.target.value)}
        onBlur={save}
        className="h-11 w-full rounded-[12px] border border-input bg-card px-3 text-right text-base font-medium tabular-nums outline-none placeholder:text-sm placeholder:font-normal focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
      />
    </form>
  );
}

/**
 * The foot of the sheet: what the Contract Holder owes and the one filled
 * action beside it, so the Clerk reads the total as they press. Open: close
 * the Visit. Closed: print the Repair Bill; reopening waits behind a quiet button.
 */
function Foot({
  visitId,
  totals,
  waiting,
  canPrice,
  closed,
}: {
  visitId: string;
  totals: Totals;
  waiting: Waiting[];
  canPrice: boolean;
  closed: Closed | null;
}) {
  const t = useTranslations("closing");
  const tBill = useTranslations("bill");
  const tErrors = useTranslations("errors");
  const [busy, startTransition] = useTransition();
  const [state, setState] = useState<ClosingState>({});
  // Requisitions still in the parts room: warn first, close only once the Clerk goes ahead.
  const [warned, setWarned] = useState(false);
  const [reopening, setReopening] = useState(false);

  const close = (despitePending: boolean) =>
    startTransition(async () => {
      const result = await closeVisitAction(visitId, despitePending);
      setState(result);
      if (result.error === "pendingRequisitions") setWarned(true);
    });

  return (
    <footer className="sticky bottom-0 z-10 mt-auto flex flex-col gap-3 border-t bg-card px-5 pt-4 pb-5 sm:px-8 rounded-b-card">
      {canPrice && warned && (
        <div role="alert" className="flex flex-col gap-3 rounded-[16px] bg-warn/10 p-4">
          <p className="flex items-start gap-2 text-lg">
            <AlertTriangle className="mt-1 size-5 flex-none text-warn" aria-hidden />
            {t("pendingWarning", { count: state.pending ?? waiting.length })}
          </p>
          <ul className="flex flex-col gap-2">
            {waiting.map((requisition) => (
              <li key={requisition.id}>
                <Link
                  href={`/requisitions/${requisition.id}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-card px-3 py-2 hover:bg-muted/50"
                >
                  <span className="font-medium">{requisition.parts}</span>
                  {requisition.workTitle && <span className="text-sm text-muted-foreground">{requisition.workTitle}</span>}
                  <span className="ml-auto text-sm font-medium text-warn">{requisition.status}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="h-12 px-4 text-base" onClick={() => setWarned(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={busy} onClick={() => close(true)} className="h-12 rounded-[12px] px-6 text-base fill-primary">
              {busy ? t("closing") : t("closeAnyway")}
            </Button>
          </div>
        </div>
      )}

      {closed?.canReopen && reopening && (
        <div className="flex flex-col gap-2 rounded-[16px] bg-muted p-4">
          <p className="text-sm text-muted-foreground">{t("reopenHint")}</p>
          <ReasonForm visitId={visitId} kind="reopen" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1">
          {totals.cooperativeSatang > 0 && (
            <p className="text-sm text-muted-foreground">{t("cooperative", { amount: formatBaht(totals.cooperativeSatang) })}</p>
          )}
          <p className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="font-medium">{t("owed")}</span>
            <span className="text-[30px] leading-tight font-semibold tracking-[-0.01em] tabular-nums">
              {formatBaht(totals.owedSatang)}
            </span>
          </p>
        </div>

        {canPrice && !warned && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => close(false)}
            className="h-14 rounded-[14px] px-7 text-[17px] fill-primary hover:brightness-105"
          >
            <Lock className="size-5" aria-hidden />
            {busy ? t("closing") : t("close")}
          </Button>
        )}

        {closed?.canReopen && !reopening && (
          <button
            type="button"
            onClick={() => setReopening(true)}
            className="flex h-11 items-center gap-2 rounded-[12px] bg-muted px-3.5 font-medium text-muted-foreground outline-none hover:bg-ground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <RotateCcw className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {t("reopen")}
          </button>
        )}
        {closed?.billHref && (
          <Link
            href={closed.billHref}
            className="flex h-14 items-center gap-2.5 rounded-[14px] fill-primary px-7 text-[17px] font-medium hover:brightness-105"
          >
            <Printer className="size-5" aria-hidden />
            {tBill("open")}
          </Link>
        )}
      </div>

      {closed?.billOptional && <p className="text-right text-sm text-muted-foreground">{closed.billOptional}</p>}
      {canPrice && !warned && <p className="text-right text-sm text-muted-foreground">{t("closeHint")}</p>}
      {state.error && state.error !== "pendingRequisitions" && (
        <p role="alert" className="text-right text-bad">
          {tErrors(state.error)}
        </p>
      )}
    </footer>
  );
}
