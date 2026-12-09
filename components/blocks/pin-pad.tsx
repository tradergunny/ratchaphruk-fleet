"use client";

import { CircleAlert, Delete } from "lucide-react";
import { useTranslations } from "next-intl";
import { PIN_LENGTH } from "@/lib/pin-format";
import { cn } from "@/lib/utils";
import styles from "./pin-pad.module.css";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

type Size = "md" | "lg";

/**
 * The four dots, a line for what went wrong, and the keypad: signing in on
 * the Tablet, and signing for parts (issue 18). The parent holds the PIN and
 * sends it on the fourth digit, with no "enter" key. Big targets: used
 * standing up, with dirty hands, on a shared screen. The PIN itself is never
 * drawn, only how many digits are in.
 *
 * PinPad is the three stacked; PinDots and PinKeys are its two halves, for a
 * screen that sets them side by side (the Tablet's sign-in).
 */
export function PinPad(props: {
  /** How many digits are typed so far. */
  filled: number;
  pending: boolean;
  /** What went wrong, already in words; the line keeps its height when empty. */
  message?: string;
  onDigit: (digit: string) => void;
  onDelete: () => void;
}) {
  return (
    <>
      <PinDots filled={props.filled} pending={props.pending} message={props.message} />
      <PinKeys
        filled={props.filled}
        pending={props.pending}
        onDigit={props.onDigit}
        onDelete={props.onDelete}
      />
    </>
  );
}

/**
 * The dots and the line under them. A refusal empties the dots, shakes them
 * once and turns them red, and says why in red; "checking" is said in grey.
 */
export function PinDots({
  filled,
  pending,
  message,
  size = "md",
}: {
  filled: number;
  pending: boolean;
  message?: string;
  size?: Size;
}) {
  const t = useTranslations("tablet");
  const refused = Boolean(message) && !pending && filled === 0;
  const large = size === "lg";
  return (
    <>
      <div
        role="status"
        aria-label={t("pinDigits", { count: filled, total: PIN_LENGTH })}
        className={cn("flex", large ? "gap-[18px]" : "gap-4", refused && styles.refused)}
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            key={index}
            className={cn(
              "rounded-full border-2 transition-colors",
              large ? "size-5" : "size-4",
              // While the PIN is checked all four stay filled.
              index < filled || pending
                ? "border-primary bg-primary"
                : refused
                  ? "border-bad"
                  : "border-[#cfcfd3]",
            )}
          />
        ))}
      </div>

      <p
        role="alert"
        className={cn(
          "flex items-start justify-center gap-2 text-center text-pretty",
          large ? "min-h-12 max-w-[30ch] text-base" : "min-h-6",
          pending ? "text-muted-foreground" : "font-medium text-bad",
          !message && !pending && "invisible",
        )}
      >
        {pending ? (
          t("checking")
        ) : (
          <>
            {message && <CircleAlert className="mt-0.5 size-5 flex-none" strokeWidth={1.75} aria-hidden />}
            {message ?? "."}
          </>
        )}
      </p>
    </>
  );
}

export function PinKeys({
  filled,
  pending,
  onDigit,
  onDelete,
  size = "md",
}: {
  filled: number;
  pending: boolean;
  onDigit: (digit: string) => void;
  onDelete: () => void;
  size?: Size;
}) {
  const t = useTranslations("tablet");
  return (
    <div className="grid w-full grid-cols-3 gap-3">
      {KEYS.map((digit) => (
        <PadKey key={digit} size={size} onClick={() => onDigit(digit)} disabled={pending}>
          {digit}
        </PadKey>
      ))}
      <span />
      <PadKey size={size} onClick={() => onDigit("0")} disabled={pending}>
        0
      </PadKey>
      <PadKey size={size} onClick={onDelete} disabled={pending || filled === 0} label={t("delete")}>
        <Delete className={size === "lg" ? "size-[30px]" : "size-7"} strokeWidth={1.75} aria-hidden />
      </PadKey>
    </div>
  );
}

function PadKey({
  children,
  onClick,
  disabled,
  label,
  size,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  size: Size;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "grid touch-manipulation place-items-center bg-muted font-medium outline-none select-none hover:bg-[#ececee] focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] active:bg-[#e0e0e3] disabled:opacity-45",
        size === "lg" ? "h-[84px] rounded-[20px] text-[32px]" : "h-[72px] rounded-[18px] text-[28px]",
      )}
    >
      {children}
    </button>
  );
}
