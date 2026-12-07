"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { PinPad } from "@/components/blocks/pin-pad";
import { SignaturePad } from "@/components/blocks/signature-pad";
import { Button } from "@/components/ui/button";
import { PIN_LENGTH } from "@/lib/pin-format";
import { signAction, type HandoverState } from "./actions";

type Mechanic = { id: string; name: string };

/**
 * The Mechanic signs for the parts on the parts room's Tablet (decision 27):
 * tap their name, sign with a finger, then type their PIN. The fourth digit
 * signs. The Storekeeper stays signed in throughout.
 */
export function SignPanel({
  requisitionId,
  seen,
  mechanics,
  requestedById,
}: {
  requisitionId: string;
  seen: string;
  mechanics: Mechanic[];
  requestedById: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [mechanic, setMechanic] = useState<Mechanic | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [step, setStep] = useState<"sign" | "pin">("sign");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<HandoverState["error"]>();
  const [pending, startTransition] = useTransition();

  const restart = () => {
    setMechanic(null);
    setSignature(null);
    setStep("sign");
    setPin("");
    setError(undefined);
  };

  const press = (digit: string) => {
    if (!mechanic || !signature || pending || pin.length >= PIN_LENGTH) return;
    const next = pin + digit;
    setError(undefined);
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    startTransition(async () => {
      const result = await signAction(requisitionId, { mechanicId: mechanic.id, pin: next, signature, seen });
      // Signing redirects and never returns here.
      setPin("");
      setError(result?.error);
      // The handover changed, or it was signed elsewhere: show it as it is now.
      if (result?.error === "changed" || result?.error === "alreadySigned") router.refresh();
    });
  };

  if (!mechanic) {
    if (mechanics.length === 0) return <p className="text-muted-foreground">{t("handover.noMechanics")}</p>;
    // Whoever asked comes first: usually the one who collects.
    const ordered = [...mechanics].sort(
      (a, b) => Number(b.id === requestedById) - Number(a.id === requestedById),
    );
    return (
      <div className="flex flex-col gap-3">
        <p className="text-lg">{t("handover.whoReceives")}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ordered.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                onClick={() => setMechanic(option)}
                className="flex min-h-20 w-full items-center gap-4 rounded-[16px] bg-muted px-5 py-3 text-left outline-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px"
              >
                <span
                  aria-hidden
                  className="grid size-12 flex-none place-items-center rounded-full bg-primary-soft text-lg font-semibold text-primary"
                >
                  {option.name.trim().slice(0, 1)}
                </span>
                <span className="truncate text-xl font-semibold">{option.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const message =
    error === "wrongPin"
      ? t("tablet.wrongPin")
      : error === "lockedPin"
        ? t("tablet.lockedPin")
        : error
          ? t(`errors.${error}`)
          : undefined;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex w-full flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={restart}
          className="flex h-11 items-center gap-2 rounded-full bg-muted px-4 font-medium outline-none hover:bg-border focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-5" aria-hidden />
          {t("tablet.notMe")}
        </button>
        <span className="text-xl font-semibold">{mechanic.name}</span>
      </div>

      {step === "sign" ? (
        <>
          <SignaturePad onChange={setSignature} />
          <Button
            type="button"
            disabled={!signature}
            onClick={() => setStep("pin")}
            className="h-14 self-end rounded-[14px] px-8 text-lg fill-primary hover:brightness-105"
          >
            {t("handover.next")}
          </Button>
        </>
      ) : (
        <div className="flex w-full max-w-sm flex-col items-center gap-6">
          <h3 className="text-center text-xl font-semibold text-balance">
            {t("handover.pinToConfirm", { name: mechanic.name })}
          </h3>
          <PinPad
            filled={pin.length}
            pending={pending}
            message={message}
            onDigit={press}
            onDelete={() => setPin((value) => value.slice(0, -1))}
          />
          <Button
            type="button"
            variant="ghost"
            className="h-12 px-4 text-base"
            disabled={pending}
            onClick={() => {
              setStep("sign");
              setSignature(null);
              setPin("");
              setError(undefined);
            }}
          >
            {t("handover.signAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}
