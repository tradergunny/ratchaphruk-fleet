"use client";

import { AlertTriangle, Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { BillWork } from "@/lib/closing";
import type { Payer } from "@/lib/generated/prisma/enums";
import { formatBaht, satangToBahtInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  closeVisitAction,
  closeWithoutRepairAction,
  reopenVisitAction,
  setPartPayerAction,
  setWorkPayerAction,
  setWorkPriceAction,
  type ClosingState,
} from "./actions";

const PAYERS: Payer[] = ["CONTRACT_HOLDER", "COOPERATIVE"];

/** A requisition still in the parts room, as the closing warning names it. */
export type Waiting = { id: string; workTitle: string | null; status: string; parts: string };

const INPUT =
  "h-12 rounded-[12px] border border-input bg-card px-3 text-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

/**
 * The counter prices the work on a Visit, sets who pays for each piece and
 * each part, and closes it (issue 23). The total is only what the Contract
 * Holder owes; what the Cooperative pays is shown apart. Read-only once the
 * Visit is closed.
 */
export function BillPanel({
  visitId,
  items,
  owedSatang,
  cooperativeSatang,
  unpricedParts,
  waiting,
  canEdit,
}: {
  visitId: string;
  items: BillWork[];
  owedSatang: number;
  cooperativeSatang: number;
  unpricedParts: number;
  /** Requisitions on this Visit not yet signed for: their parts are not on the bill. */
  waiting: Waiting[];
  /** The Visit is open and this person closes Visits. */
  canEdit: boolean;
}) {
  const t = useTranslations("closing");

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3">
        {items.map((item) => (
          <WorkCharge key={item.id} visitId={visitId} item={item} canEdit={canEdit} />
        ))}
      </ol>

      {unpricedParts > 0 && <p className="text-warn">{t("unpricedParts", { count: unpricedParts })}</p>}
      <CloseBar
        visitId={visitId}
        waiting={waiting}
        canEdit={canEdit}
        owedSatang={owedSatang}
        cooperativeSatang={cooperativeSatang}
      />
    </div>
  );
}

function WorkCharge({ visitId, item, canEdit }: { visitId: string; item: BillWork; canEdit: boolean }) {
  const t = useTranslations("closing");
  const tErrors = useTranslations("errors");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ClosingState["error"]>();
  const shown = item.priceSatang == null ? "" : satangToBahtInput(item.priceSatang);
  const [price, setPrice] = useState(shown);
  const dirty = price.trim() !== shown;

  const run = (action: () => Promise<ClosingState>) =>
    startTransition(async () => {
      const result = await action();
      setError(result.error);
    });

  return (
    <li className="flex flex-col gap-3 rounded-[16px] bg-muted p-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">{item.title}</p>
          {item.suggested && <p className="text-sm text-muted-foreground">{t("suggested")}</p>}
          {item.priceSatang == null && <p className="text-sm font-medium text-warn">{t("noPrice")}</p>}
          {item.changed && (
            <p className="text-sm text-muted-foreground">
              {t("changed", {
                from: item.changed.fromSatang == null ? "-" : formatBaht(item.changed.fromSatang),
                name: item.changed.byName,
              })}
            </p>
          )}
        </div>
        {canEdit ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => setWorkPriceAction(visitId, item.id, price));
            }}
          >
            <input
              inputMode="decimal"
              aria-label={t("priceOf", { title: item.title })}
              placeholder={t("price")}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className={cn(INPUT, "w-32 text-right tabular-nums")}
            />
            {dirty && (
              <Button type="submit" disabled={busy} className="h-12 rounded-[12px] px-4 text-base fill-primary">
                {t("save")}
              </Button>
            )}
          </form>
        ) : (
          <p className="text-lg font-semibold tabular-nums">
            {item.priceSatang == null ? "-" : formatBaht(item.priceSatang)}
          </p>
        )}
      </div>

      {canEdit ? (
        <PayerChoice
          value={item.payer}
          disabled={busy}
          onChange={(payer) => run(() => setWorkPayerAction(visitId, item.id, payer))}
        />
      ) : (
        <PayerTag payer={item.payer} />
      )}

      {item.parts.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-sm font-medium text-muted-foreground">{t("parts")}</p>
          <ul className="flex flex-col gap-2">
            {item.parts.map((part) => (
              <li key={part.lineId} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1">
                  <p>{t("partLine", { name: part.name, quantity: part.quantity })}</p>
                  <p className={cn("text-sm", part.unitSatang == null ? "text-warn" : "text-muted-foreground")}>
                    {part.unitSatang == null ? t("notOnList") : t("unit", { price: formatBaht(part.unitSatang) })}
                    {part.ownPayer && ` · ${t("ownPayer")}`}
                  </p>
                </div>
                <span className="font-medium tabular-nums">
                  {part.totalSatang == null ? "-" : formatBaht(part.totalSatang)}
                </span>
                {canEdit ? (
                  <PayerChoice
                    small
                    value={part.payer}
                    disabled={busy}
                    onChange={(payer) => run(() => setPartPayerAction(visitId, part.lineId, payer))}
                  />
                ) : (
                  <PayerTag payer={part.payer} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p role="alert" className="text-bad">
          {tErrors(error)}
        </p>
      )}
    </li>
  );
}

/** Who pays, once it can no longer change. */
function PayerTag({ payer }: { payer: Payer }) {
  const t = useTranslations("closing");
  return (
    <span
      className={cn(
        "w-fit rounded-full px-3 py-1 text-sm font-medium",
        payer === "COOPERATIVE" ? "bg-warn/15 text-warn" : "bg-primary-soft text-primary-lo",
      )}
    >
      {t(payer)}
    </span>
  );
}

/** Who pays: two buttons, the chosen one filled. */
function PayerChoice({
  value,
  disabled,
  small,
  onChange,
}: {
  value: Payer;
  disabled: boolean;
  small?: boolean;
  onChange: (payer: Payer) => void;
}) {
  const t = useTranslations("closing");
  return (
    <div role="group" aria-label={t("payer")} className="flex w-fit gap-1 rounded-full bg-card p-1">
      {PAYERS.map((payer) => (
        <button
          key={payer}
          type="button"
          aria-pressed={value === payer}
          disabled={disabled || value === payer}
          onClick={() => onChange(payer)}
          className={cn(
            "rounded-full font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            small ? "h-9 px-3 text-sm" : "h-11 px-4",
            value === payer
              ? payer === "COOPERATIVE"
                ? "bg-warn/15 text-warn"
                : "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted disabled:hover:bg-transparent",
          )}
        >
          {t(payer)}
        </button>
      ))}
    </div>
  );
}

/**
 * The foot of the bill: what the Contract Holder owes and, while the Visit is
 * open, the button that closes it, side by side so the Clerk reads the total
 * as they press.
 */
function CloseBar({
  visitId,
  waiting,
  canEdit,
  owedSatang,
  cooperativeSatang,
}: {
  visitId: string;
  waiting: Waiting[];
  canEdit: boolean;
  owedSatang: number;
  cooperativeSatang: number;
}) {
  const t = useTranslations("closing");
  const tErrors = useTranslations("errors");
  const [busy, startTransition] = useTransition();
  const [state, setState] = useState<ClosingState>({});
  // Requisitions still in the parts room: warn first, close only once the Clerk goes ahead.
  const [warned, setWarned] = useState(false);

  const close = (despitePending: boolean) =>
    startTransition(async () => {
      const result = await closeVisitAction(visitId, despitePending);
      setState(result);
      if (result.error === "pendingRequisitions") setWarned(true);
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[16px] bg-primary-soft px-4 py-4">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-medium">{t("owed")}</span>
            <span className="text-3xl font-semibold tabular-nums">{formatBaht(owedSatang)}</span>
          </p>
          {cooperativeSatang > 0 && (
            <p className="text-muted-foreground">{t("cooperative", { amount: formatBaht(cooperativeSatang) })}</p>
          )}
        </div>
        {canEdit && !warned && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => close(false)}
            className="h-14 rounded-[14px] px-8 text-lg fill-primary hover:brightness-105"
          >
            <Lock className="size-5" aria-hidden />
            {busy ? t("closing") : t("close")}
          </Button>
        )}
      </div>

      {canEdit && !warned && <p className="text-right text-sm text-muted-foreground">{t("closeHint")}</p>}
      {state.error && state.error !== "pendingRequisitions" && (
        <p role="alert" className="text-right text-bad">
          {tErrors(state.error)}
        </p>
      )}

      {canEdit && warned && (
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
                  {requisition.workTitle && (
                    <span className="text-sm text-muted-foreground">{requisition.workTitle}</span>
                  )}
                  <span className="ml-auto rounded-full bg-warn/15 px-3 py-0.5 text-sm font-medium text-warn">
                    {requisition.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="h-12 px-4 text-base" onClick={() => setWarned(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => close(true)}
              className="h-12 rounded-[12px] px-6 text-base fill-primary"
            >
              {busy ? t("closing") : t("closeAnyway")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A reason and a button: closing without a repair, or a Manager reopening. */
export function ReasonForm({ visitId, kind }: { visitId: string; kind: "noRepair" | "reopen" }) {
  const t = useTranslations("closing");
  const tErrors = useTranslations("errors");
  const [reason, setReason] = useState("");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<ClosingState["error"]>();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result =
            kind === "noRepair"
              ? await closeWithoutRepairAction(visitId, reason)
              : await reopenVisitAction(visitId, reason);
          setError(result.error);
          if (result.ok) setReason("");
        });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t("reason")}</span>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={kind === "noRepair" ? t("reasonPlaceholder") : undefined}
          maxLength={200}
          className={cn(INPUT, "w-full")}
        />
      </label>
      {error && (
        <p role="alert" className="text-bad">
          {tErrors(error)}
        </p>
      )}
      <Button
        type="submit"
        variant={kind === "noRepair" ? "outline" : "default"}
        disabled={busy || !reason.trim()}
        className="h-12 self-end rounded-[12px] px-6 text-base"
      >
        {kind === "reopen" && <RotateCcw className="size-5" aria-hidden />}
        {kind === "noRepair" ? t("closeNoRepair") : t("reopen")}
      </Button>
    </form>
  );
}
