"use client";

import { ArrowLeft, Delete } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { PIN_LENGTH } from "@/lib/pin-format";
import { cn } from "@/lib/utils";
import { pinSignIn, type PinSignInState } from "./actions";

type Person = { id: string; name: string; role: "MECHANIC" | "STOREKEEPER" };

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/**
 * The Tablet's two steps: tap your name, type your PIN. The PIN goes in on
 * its fourth digit, with no "enter" key, so the next person is in within a
 * few seconds. Big targets throughout: this is used standing up, with dirty
 * hands, on a shared screen.
 */
export function TabletSignIn({ people }: { people: Person[] }) {
  const t = useTranslations();
  const [person, setPerson] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<PinSignInState["error"]>();
  const [pending, startTransition] = useTransition();

  const submit = (staffId: string, value: string) =>
    startTransition(async () => {
      const result = await pinSignIn(staffId, value);
      // A right PIN redirects and never returns here.
      setPin("");
      setError(result?.error);
    });

  const press = (digit: string) => {
    if (!person || pending || pin.length >= PIN_LENGTH) return;
    const next = pin + digit;
    setError(undefined);
    setPin(next);
    if (next.length === PIN_LENGTH) submit(person.id, next);
  };

  const back = () => {
    setPerson(null);
    setPin("");
    setError(undefined);
  };

  // A keyboard works too, for a tablet with one attached.
  useEffect(() => {
    if (!person) return;
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setPin((value) => value.slice(0, -1));
      else if (event.key === "Escape") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!person) {
    return (
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {people.map((option) => (
          <li key={option.id}>
            <button
              type="button"
              onClick={() => setPerson(option)}
              className="flex min-h-24 w-full items-center gap-4 rounded-card bg-card px-5 py-4 text-left shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px"
            >
              <span
                aria-hidden
                className="grid size-14 flex-none place-items-center rounded-full bg-primary-soft text-xl font-semibold text-primary"
              >
                {option.name.trim().slice(0, 1)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xl font-semibold">{option.name}</span>
                <span className="block text-muted-foreground">{t(`roles.${option.role}`)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-6 rounded-card bg-card px-6 py-7 shadow-card">
      <div className="flex w-full items-center gap-3">
        <button
          type="button"
          onClick={back}
          className="flex h-11 items-center gap-2 rounded-full bg-muted px-4 font-medium outline-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-5" aria-hidden />
          {t("tablet.notMe")}
        </button>
      </div>
      <h2 className="text-center text-xl font-semibold text-balance">
        {t("tablet.enterPin", { name: person.name })}
      </h2>

      <div
        role="status"
        aria-label={t("tablet.pinDigits", { count: pin.length, total: PIN_LENGTH })}
        className="flex gap-4"
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-4 rounded-full border-2",
              index < pin.length ? "border-primary bg-primary" : "border-input",
            )}
          />
        ))}
      </div>

      <p role="alert" className={cn("min-h-6 text-center text-bad", !error && !pending && "invisible")}>
        {pending
          ? t("tablet.checking")
          : error === "locked"
            ? t("tablet.lockedPin")
            : error === "wrong"
              ? t("tablet.wrongPin")
              : "."}
      </p>

      <div className="grid w-full grid-cols-3 gap-3">
        {KEYS.map((digit) => (
          <PadKey key={digit} onClick={() => press(digit)} disabled={pending}>
            {digit}
          </PadKey>
        ))}
        <span />
        <PadKey onClick={() => press("0")} disabled={pending}>
          0
        </PadKey>
        <PadKey
          onClick={() => setPin((value) => value.slice(0, -1))}
          disabled={pending || pin.length === 0}
          label={t("tablet.delete")}
        >
          <Delete className="size-7" aria-hidden />
        </PadKey>
      </div>
    </div>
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
