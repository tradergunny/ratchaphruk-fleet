"use client";

import { Delete } from "lucide-react";
import { useTranslations } from "next-intl";
import { PIN_LENGTH } from "@/lib/pin-format";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/**
 * The four dots, a line for what went wrong, and the keypad: signing in on
 * the Tablet, and signing for parts (issue 18). The parent holds the PIN and
 * sends it on the fourth digit, with no "enter" key. Big targets: used
 * standing up, with dirty hands, on a shared screen.
 */
export function PinPad({
  filled,
  pending,
  message,
  onDigit,
  onDelete,
}: {
  /** How many digits are typed so far. */
  filled: number;
  pending: boolean;
  /** What went wrong, already in words; the line keeps its height when empty. */
  message?: string;
  onDigit: (digit: string) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("tablet");
  return (
    <>
      <div role="status" aria-label={t("pinDigits", { count: filled, total: PIN_LENGTH })} className="flex gap-4">
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-4 rounded-full border-2",
              index < filled ? "border-primary bg-primary" : "border-input",
            )}
          />
        ))}
      </div>

      <p role="alert" className={cn("min-h-6 text-center text-bad", !message && !pending && "invisible")}>
        {pending ? t("checking") : (message ?? ".")}
      </p>

      <div className="grid w-full grid-cols-3 gap-3">
        {KEYS.map((digit) => (
          <PadKey key={digit} onClick={() => onDigit(digit)} disabled={pending}>
            {digit}
          </PadKey>
        ))}
        <span />
        <PadKey onClick={() => onDigit("0")} disabled={pending}>
          0
        </PadKey>
        <PadKey onClick={onDelete} disabled={pending || filled === 0} label={t("delete")}>
          <Delete className="size-7" aria-hidden />
        </PadKey>
      </div>
    </>
  );
}

function PadKey({
  children,
  onClick,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid h-[72px] place-items-center rounded-[18px] bg-muted text-[28px] font-medium outline-none select-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:opacity-50"
    >
      {children}
    </button>
  );
}
