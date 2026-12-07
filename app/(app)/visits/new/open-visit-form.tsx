"use client";

import { AlertTriangle, CalendarCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Field } from "@/components/blocks/action-form";
import { Button } from "@/components/ui/button";
import { INPUT_CLASS } from "@/lib/ui";
import { openVisitAction, type OpenVisitState } from "../actions";

const REASONS = ["DISPLAY_BROKEN", "ODOMETER_NOT_WORKING", "UNREADABLE", "OTHER"] as const;

const digits = (value: string) => value.replace(/[\s,._]/g, "");
const km = (value: number) => value.toLocaleString("en-US");

/**
 * Opening a Visit takes this one form (issue 14). The fields are held in
 * state so a refused submit keeps what was typed.
 */
export function OpenVisitForm({
  carId,
  holder,
  lastMileageKm,
  branches,
  appointment,
}: {
  carId: string;
  /** The car's recorded Contract Holder, already formatted. */
  holder: { name: string; since: string } | null;
  lastMileageKm: number | null;
  /** For a Manager, who chooses the Branch. Null for everyone else. */
  branches: { id: string; name: string }[] | null;
  /** The car's Appointment to come at this Branch, already formatted (issue 29). */
  appointment: { id: string; branchId: string; when: string; work: string; problem: string | null } | null;
}) {
  const t = useTranslations();
  const [state, action, pending] = useActionState<OpenVisitState, FormData>(openVisitAction, {});
  const [editingHolder, setEditingHolder] = useState(!holder);
  const [chargedName, setChargedName] = useState("");
  const [noMileage, setNoMileage] = useState(false);
  const [mileage, setMileage] = useState("");
  const [reason, setReason] = useState("");
  const [confirmLow, setConfirmLow] = useState(false);
  const [planned, setPlanned] = useState(appointment != null);
  const [symptom, setSymptom] = useState(appointment?.problem ?? "");
  const [broughtBy, setBroughtBy] = useState("");
  const [branchId, setBranchId] = useState(appointment?.branchId ?? (branches?.length === 1 ? branches[0]!.id : ""));

  const typedKm = /^\d+$/.test(digits(mileage)) ? Number(digits(mileage)) : null;
  const last = state.lastMileageKm ?? lastMileageKm;
  const below = !noMileage && typedKm != null && last != null && typedKm < last;

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="carId" value={carId} />

      {appointment && (
        <label className="flex items-start gap-3 rounded-[16px] bg-primary/10 px-4 py-3">
          <input
            type="checkbox"
            name="appointmentId"
            value={appointment.id}
            checked={planned}
            onChange={(event) => setPlanned(event.target.checked)}
            className="mt-1 size-5 flex-none"
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-semibold">
              <CalendarCheck className="size-4" aria-hidden />
              {t("appointments.planned")}
            </span>
            <span className="block">{t("appointments.plannedHint", { when: appointment.when, work: appointment.work })}</span>
            {appointment.problem && (
              <span className="block text-sm text-muted-foreground">
                {t("appointments.plannedProblem", { problem: appointment.problem })}
              </span>
            )}
          </span>
        </label>
      )}

      {editingHolder ? (
        <div className="flex flex-col gap-2">
          <Field label={t("visits.chargedName")}>
            <input
              name="chargedName"
              value={chargedName}
              onChange={(event) => setChargedName(event.target.value)}
              required
              maxLength={80}
              autoComplete="off"
              placeholder={t("visits.chargedNamePlaceholder")}
              className={INPUT_CLASS}
            />
          </Field>
          <p className="flex gap-2 rounded-[12px] bg-warn/10 px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 flex-none text-warn" aria-hidden />
            {holder ? t("visits.mismatchNote", { name: holder.name }) : t("visits.noHolderNote")}
          </p>
          {holder && (
            <button
              type="button"
              onClick={() => setEditingHolder(false)}
              className="self-start text-sm font-medium text-primary hover:underline"
            >
              {t("visits.useHolder", { name: holder.name })}
            </button>
          )}
        </div>
      ) : (
        holder && (
          <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">{t("visits.chargedTo")}</span>
              <span className="block font-semibold">{holder.name}</span>
              <span className="block text-sm text-muted-foreground">
                {t("visits.contractHolderSince", { date: holder.since })}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setEditingHolder(true)}
              className="flex-none text-sm font-medium text-primary hover:underline"
            >
              {t("visits.wrongHolder")}
            </button>
          </div>
        )
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {branches && (
          <Field label={t("visits.branch")} className="sm:col-span-2">
            <select
              name="branchId"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              required
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                {t("visits.chooseBranch")}
              </option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="flex flex-col gap-1">
          {noMileage ? (
            <Field label={t("visits.reason")}>
              <select
                name="missingReason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                className={INPUT_CLASS}
              >
                <option value="" disabled>
                  {t("visits.chooseReason")}
                </option>
                {REASONS.map((value) => (
                  <option key={value} value={value}>
                    {t(`visits.reasons.${value}`)}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field
              label={
                last != null
                  ? `${t("visits.mileage")} · ${t("visits.mileageLast", { km: km(last) })}`
                  : t("visits.mileage")
              }
            >
              <input
                name="mileage"
                value={mileage}
                onChange={(event) => {
                  setMileage(event.target.value);
                  setConfirmLow(false);
                }}
                required
                inputMode="numeric"
                autoComplete="off"
                placeholder={t("visits.mileagePlaceholder", { km: km((last ?? 100_000) + 540) })}
                className={INPUT_CLASS}
              />
            </Field>
          )}
          {below && (
            <div className="flex flex-col gap-1 text-sm">
              <p className="text-warn">{t("visits.belowLast", { km: km(last!) })}</p>
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  name="confirmLowMileage"
                  checked={confirmLow}
                  onChange={(event) => setConfirmLow(event.target.checked)}
                  className="size-4"
                />
                {t("visits.confirmLow")}
              </label>
            </div>
          )}
          <button
            type="button"
            onClick={() => setNoMileage((value) => !value)}
            className="self-start text-sm font-medium text-primary hover:underline"
          >
            {noMileage ? t("visits.backToMileage") : t("visits.cannotRead")}
          </button>
        </div>

        <Field label={t("visits.broughtBy")}>
          <input
            name="broughtBy"
            value={broughtBy}
            onChange={(event) => setBroughtBy(event.target.value)}
            maxLength={80}
            autoComplete="off"
            placeholder={t("visits.broughtByPlaceholder")}
            className={INPUT_CLASS}
          />
        </Field>

        <Field label={t("visits.symptom")} className="sm:col-span-2">
          <input
            name="symptom"
            value={symptom}
            onChange={(event) => setSymptom(event.target.value)}
            required
            maxLength={500}
            autoComplete="off"
            placeholder={t("visits.symptomPlaceholder")}
            className={INPUT_CLASS}
          />
        </Field>
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-12 self-end px-6 text-base fill-primary hover:brightness-105">
        {pending ? t("visits.opening") : t("visits.open")}
      </Button>
    </form>
  );
}
