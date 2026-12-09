"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { closeWithoutRepairAction, reopenVisitAction, type ClosingState } from "./actions";

/** A requisition still in the parts room, as the closing warning names it. */
export type Waiting = { id: string; workTitle: string | null; status: string; parts: string };

const INPUT =
  "h-12 rounded-[12px] border border-input bg-card px-3 text-lg outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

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
