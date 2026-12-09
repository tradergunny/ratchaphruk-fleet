"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { PinDots, PinKeys } from "@/components/blocks/pin-pad";
import { PIN_LENGTH } from "@/lib/pin-format";
import { pinSignIn, type PinSignInState } from "./actions";

type Role = "MECHANIC" | "STOREKEEPER";
type Person = { id: string; name: string; role: Role };

const ROLES: Role[] = ["MECHANIC", "STOREKEEPER"];

/**
 * The letter in a person's circle. A Thai name that opens with a leading
 * vowel (เ แ โ ใ ไ) keeps the consonant after it, or the vowel stands alone.
 */
function initialOf(name: string) {
  const letters = Array.from(name.trim());
  return /^[เแโใไ]$/.test(letters[0] ?? "") ? letters.slice(0, 2).join("") : (letters[0] ?? "");
}

function Face({ name, large }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid flex-none place-items-center rounded-full bg-primary-soft font-semibold text-primary ${
        large ? "size-[76px] text-[30px]" : "size-16 text-[26px]"
      }`}
    >
      {initialOf(name)}
    </span>
  );
}

/**
 * The Tablet's two steps: tap your name, type your PIN. The PIN goes in on
 * its fourth digit, with no "enter" key, so the next person is in within a
 * few seconds. Big targets throughout: this is used standing up, with dirty
 * hands, on a shared screen. `children` is the question card above the names.
 */
export function TabletSignIn({ people, children }: { people: Person[]; children: ReactNode }) {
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
      <>
        {children}
        {ROLES.map((role) => {
          const group = people.filter((option) => option.role === role);
          if (group.length === 0) return null;
          return (
            <section key={role} aria-labelledby={`names-${role}`}>
              <h2 id={`names-${role}`} className="mx-1 mt-6 mb-3 text-lg leading-[1.3] font-semibold">
                {t(`roles.${role}`)}
                <span className="ml-1.5 text-sm font-normal text-muted-foreground">({group.length})</span>
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.map((option) => (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => setPerson(option)}
                      className="flex min-h-28 w-full touch-manipulation items-center gap-[18px] rounded-card bg-card px-[22px] py-5 text-left shadow-card outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px active:bg-[#ececee]"
                    >
                      <Face name={option.name} />
                      <span className="min-w-0 text-[22px] leading-tight font-semibold text-balance">
                        {option.name}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </>
    );
  }

  // One card in two halves on a Tablet lying down: who, and the way back, at
  // the left; the keys at the right. Standing up, the keys go under.
  return (
    <section className="m-auto grid w-full max-w-[460px] rounded-card bg-card shadow-card lg:max-w-[820px] lg:grid-cols-[minmax(0,1fr)_384px]">
      <div className="flex flex-col px-7 pt-6 pb-7">
        <button
          type="button"
          onClick={back}
          className="flex h-14 touch-manipulation items-center gap-2.5 self-start rounded-full bg-muted pr-[22px] pl-4 text-[17px] font-medium outline-none select-none hover:bg-[#ececee] focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-[#e0e0e3]"
        >
          <ArrowLeft className="size-[22px]" strokeWidth={1.75} aria-hidden />
          {t("tablet.backToNames")}
        </button>
        <div className="flex flex-1 flex-col items-center justify-center pt-5 pb-2 text-center">
          <Face name={person.name} large />
          <h1 className="mt-3.5 text-2xl leading-tight font-semibold tracking-[-0.01em] text-balance">
            {t("tablet.enterPin", { name: person.name })}
          </h1>
          <p className="text-base text-muted-foreground">{t(`roles.${person.role}`)}</p>
          <div className="mt-[26px] flex flex-col items-center gap-4">
            <PinDots
              size="lg"
              filled={pin.length}
              pending={pending}
              message={
                error === "locked" ? t("tablet.lockedPin") : error === "wrong" ? t("tablet.wrongPin") : undefined
              }
            />
          </div>
        </div>
      </div>
      <div className="flex items-center border-t p-7 lg:border-t-0 lg:border-l">
        <PinKeys
          size="lg"
          filled={pin.length}
          pending={pending}
          onDigit={press}
          onDelete={() => setPin((value) => value.slice(0, -1))}
        />
      </div>
    </section>
  );
}
