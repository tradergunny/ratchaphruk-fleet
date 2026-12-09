"use client";

import { AlertTriangle, ArrowRight, CalendarCheck, ChevronDown, CircleAlert, PenLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { VisitError } from "@/lib/visits";
import { openVisitAction, type OpenVisitState } from "../actions";

const REASONS = ["DISPLAY_BROKEN", "ODOMETER_NOT_WORKING", "UNREADABLE", "OTHER"] as const;

const digits = (value: string) => value.replace(/[\s,._]/g, "");
const km = (value: number) => value.toLocaleString("en-US");

type FieldName = "branch" | "charged" | "mileage" | "symptom";

/** The field a refusal is about. One about no single field is said at the foot. */
const FIELD_OF: Partial<Record<VisitError, FieldName>> = {
  branchRequired: "branch",
  branchClosed: "branch",
  chargedNameRequired: "charged",
  mileageRequired: "mileage",
  invalidMileage: "mileage",
  mileageBelowLast: "mileage",
  symptomRequired: "symptom",
  symptomTooLong: "symptom",
};

// A field as DESIGN.md draws it (Inputs), 48px high for the counter.
const INPUT =
  "h-12 w-full rounded-[12px] border-2 border-transparent bg-muted px-3 text-base outline-none placeholder:text-faint focus-visible:border-primary focus-visible:bg-card aria-invalid:border-bad aria-invalid:bg-card";
const LINK =
  "rounded-[6px] text-[13.5px] font-medium text-primary-lo outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";
const NOTE = "flex gap-2.5 rounded-[12px] bg-warn/10 px-3.5 py-2.5 text-sm text-warn";

/**
 * Opening a Visit takes this one form (issue 14). The fields are held in
 * state so a refused submit keeps what was typed. Each is a row parted from
 * the next by a hairline, its label at the left (above it on a phone); what
 * is unusual about a field unfolds inside its own row.
 */
export function OpenVisitForm({
  carId,
  columns,
  holder,
  lastMileageKm,
  branches,
  appointment,
  children,
}: {
  carId: string;
  /** The sheet's two columns: the form, and what is read beside it. */
  columns: string;
  /** The car's recorded Contract Holder, already formatted. */
  holder: { name: string; since: string } | null;
  lastMileageKm: number | null;
  /** For a Manager, who chooses the Branch. Null for everyone else. */
  branches: { id: string; name: string }[] | null;
  /** The car's Appointment to come at this Branch, already formatted (issue 29). */
  appointment: { id: string; branchId: string; when: string; work: string; problem: string | null } | null;
  /** What is read beside the form: the car's last Visits. */
  children: ReactNode;
}) {
  const t = useTranslations();
  const id = useId();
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
  // A refusal stays on its field until that field is changed.
  const [answered, setAnswered] = useState<OpenVisitState | null>(null);

  const typedKm = /^\d+$/.test(digits(mileage)) ? Number(digits(mileage)) : null;
  const last = state.lastMileageKm ?? lastMileageKm;
  const below = !noMileage && typedKm != null && last != null && typedKm < last;

  const error = state === answered ? undefined : state.error;
  const shown: Record<FieldName, boolean> = {
    branch: branches != null,
    charged: editingHolder,
    mileage: true,
    symptom: true,
  };
  const mapped = error && FIELD_OF[error];
  const errorField = mapped && shown[mapped] ? mapped : null;
  const touched = (field: FieldName) => {
    if (errorField === field) setAnswered(state);
  };
  const message = (field: FieldName) =>
    errorField === field && (
      <p id={`${id}-${field}-error`} role="alert" className="text-[13px] text-bad">
        {t(`errors.${error!}`)}
      </p>
    );
  const invalid = (field: FieldName) =>
    errorField === field ? { "aria-invalid": true, "aria-describedby": `${id}-${field}-error` } : {};

  // At the counter's desk the cursor starts in the first thing to type. Not
  // on a phone or a Tablet, where it would open the keyboard over the car.
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches) first.current?.focus();
  }, []);

  return (
    <form action={action} className="flex flex-col">
      <input type="hidden" name="carId" value={carId} />

      <div className={columns}>
        <div className="px-5 pt-1.5 pb-2 sm:px-8">
          {appointment && (
            <label className="mt-[18px] mb-0.5 flex cursor-pointer items-start gap-3 rounded-[14px] bg-primary-soft px-4 py-3.5">
              <input
                type="checkbox"
                name="appointmentId"
                value={appointment.id}
                checked={planned}
                onChange={(event) => setPlanned(event.target.checked)}
                className="mt-0.5 size-5 flex-none accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-base font-medium">
                  {t("appointments.planned")}
                  <CalendarCheck className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="block text-sm text-muted-foreground">
                  {t("appointments.plannedHint", { when: appointment.when, work: appointment.work })}
                </span>
                {appointment.problem && (
                  <span className="block text-sm text-muted-foreground">
                    {t("appointments.plannedProblem", { problem: appointment.problem })}
                  </span>
                )}
              </span>
            </label>
          )}

          <div className={cn("divide-y", appointment && "[&>*:first-child]:border-t-0")}>
            {branches && (
              <Row label={t("visits.branch")} htmlFor={`${id}-branch`}>
                <div className="relative">
                  <select
                    id={`${id}-branch`}
                    name="branchId"
                    value={branchId}
                    onChange={(event) => {
                      setBranchId(event.target.value);
                      touched("branch");
                    }}
                    required
                    className={cn(INPUT, "appearance-none pr-10", !branchId && "text-faint")}
                    {...invalid("branch")}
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
                  <ChevronDown
                    className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                </div>
                {message("branch")}
              </Row>
            )}

            {editingHolder ? (
              <Row label={t("visits.chargedTo")} htmlFor={`${id}-charged`}>
                <input
                  id={`${id}-charged`}
                  ref={holder ? undefined : first}
                  name="chargedName"
                  value={chargedName}
                  onChange={(event) => {
                    setChargedName(event.target.value);
                    touched("charged");
                  }}
                  required
                  maxLength={80}
                  autoComplete="off"
                  aria-label={t("visits.chargedName")}
                  placeholder={t("visits.chargedNamePlaceholder")}
                  className={INPUT}
                  {...invalid("charged")}
                />
                {message("charged")}
                <p className={NOTE}>
                  <AlertTriangle className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden />
                  {holder ? t("visits.mismatchNote", { name: holder.name }) : t("visits.noHolderNote")}
                </p>
                {holder && (
                  <button type="button" onClick={() => setEditingHolder(false)} className={cn(LINK, "self-start")}>
                    {t("visits.useHolder", { name: holder.name })}
                  </button>
                )}
              </Row>
            ) : (
              holder && (
                <Row label={t("visits.chargedTo")} flat>
                  <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2">
                    <p className="min-w-0 flex-1">
                      <span className="block text-base leading-snug font-medium">{holder.name}</span>
                      <span className="block text-[13.5px] text-muted-foreground">
                        {t("visits.contractHolderSince", { date: holder.since })}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setEditingHolder(true)}
                      className="flex h-9 flex-none items-center gap-1.5 rounded-full bg-muted px-3.5 text-sm font-medium whitespace-nowrap text-primary-lo outline-none hover:bg-ground focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:h-11"
                    >
                      <PenLine className="size-4" strokeWidth={1.75} aria-hidden />
                      {t("visits.wrongHolder")}
                    </button>
                  </div>
                </Row>
              )
            )}

            <Row label={t("visits.broughtByLabel")} note={t("visits.optional")} htmlFor={`${id}-brought`}>
              <input
                id={`${id}-brought`}
                name="broughtBy"
                value={broughtBy}
                onChange={(event) => setBroughtBy(event.target.value)}
                maxLength={80}
                autoComplete="off"
                placeholder={t("visits.broughtByPlaceholder")}
                className={INPUT}
              />
            </Row>

            <Row
              label={t("visits.mileage")}
              note={noMileage ? t("visits.reasonWhy") : undefined}
              htmlFor={noMileage ? undefined : `${id}-mileage`}
              labelId={`${id}-mileage-label`}
            >
              {noMileage ? (
                <div role="radiogroup" aria-labelledby={`${id}-mileage-label`} className="flex flex-wrap gap-1.5">
                  {REASONS.map((value) => (
                    <label key={value} className="cursor-pointer">
                      <input
                        type="radio"
                        name="missingReason"
                        value={value}
                        checked={reason === value}
                        onChange={() => {
                          setReason(value);
                          touched("mileage");
                        }}
                        required
                        className="peer sr-only"
                      />
                      <span className="flex h-11 items-center rounded-full bg-muted px-3.5 text-muted-foreground peer-checked:bg-foreground peer-checked:font-medium peer-checked:text-card peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:bg-ground peer-checked:hover:bg-foreground">
                        {t(`visits.reasons.${value}`)}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="relative">
                  <input
                    id={`${id}-mileage`}
                    ref={holder ? first : undefined}
                    name="mileage"
                    value={mileage}
                    onChange={(event) => {
                      setMileage(event.target.value);
                      setConfirmLow(false);
                      touched("mileage");
                    }}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t("visits.mileagePlaceholder", { km: km((last ?? 100_000) + 540) })}
                    className={cn(INPUT, "pr-14 tabular-nums")}
                    {...invalid("mileage")}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-muted-foreground">
                    {t("visits.kmUnit")}
                  </span>
                </div>
              )}
              {message("mileage")}
              {below && (
                <div className={NOTE}>
                  <AlertTriangle className="mt-0.5 size-4 flex-none" strokeWidth={1.75} aria-hidden />
                  <div className="flex flex-col gap-1.5">
                    <p>{t("visits.belowLast", { km: km(last!) })}</p>
                    <label className="flex min-h-7 cursor-pointer items-center gap-2 font-medium text-foreground">
                      <input
                        type="checkbox"
                        name="confirmLowMileage"
                        checked={confirmLow}
                        onChange={(event) => {
                          setConfirmLow(event.target.checked);
                          touched("mileage");
                        }}
                        className="size-5 flex-none accent-primary"
                      />
                      {t("visits.confirmLow")}
                    </label>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13.5px] text-muted-foreground tabular-nums">
                <span>{!noMileage && last != null && t("visits.mileageLast", { km: t("visits.km", { km: km(last) }) })}</span>
                <button
                  type="button"
                  onClick={() => {
                    setNoMileage((value) => !value);
                    touched("mileage");
                  }}
                  className={cn(LINK, "max-lg:py-2")}
                >
                  {noMileage ? t("visits.backToMileage") : t("visits.cannotRead")}
                </button>
              </div>
            </Row>

            <Row label={t("visits.symptom")} htmlFor={`${id}-symptom`}>
              <input
                id={`${id}-symptom`}
                name="symptom"
                value={symptom}
                onChange={(event) => {
                  setSymptom(event.target.value);
                  touched("symptom");
                }}
                required
                maxLength={500}
                autoComplete="off"
                placeholder={t("visits.symptomPlaceholder")}
                className={INPUT}
                {...invalid("symptom")}
              />
              {message("symptom")}
            </Row>
          </div>
        </div>

        {children}
      </div>

      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-b-card border-t bg-card px-5 pt-4 pb-5 sm:px-8">
        {error && !errorField && (
          <p role="alert" className="flex min-w-0 flex-1 basis-60 items-center gap-2 text-sm text-bad">
            <CircleAlert className="size-4 flex-none" strokeWidth={1.75} aria-hidden />
            {t(`errors.${error}`)}
          </p>
        )}
        <Button
          type="submit"
          disabled={pending}
          className="ml-auto h-14 gap-2.5 rounded-[14px] px-7 text-[17px] fill-primary hover:brightness-105 max-sm:w-full"
        >
          {pending ? t("visits.opening") : t("visits.open")}
          {!pending && <ArrowRight className="size-5" aria-hidden />}
        </Button>
      </footer>
    </form>
  );
}

/** One row of the form: the label at the left, above the field on a phone. */
function Row({
  label,
  note,
  htmlFor,
  labelId,
  flat = false,
  children,
}: {
  label: string;
  /** A quieter word under the label, such as "optional". */
  note?: string;
  htmlFor?: string;
  labelId?: string;
  /** The row holds words to read, not a field: the label sits at their top. */
  flat?: boolean;
  children: ReactNode;
}) {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-1.5 py-3.5 sm:grid-cols-[136px_minmax(0,1fr)] sm:py-[18px]">
      <Label
        id={labelId}
        htmlFor={htmlFor}
        className={cn("text-sm text-muted-foreground", flat ? "sm:pt-0.5" : "sm:pt-[13px]")}
      >
        {label}
        {note && <span className="text-[13px] text-faint max-sm:ml-1.5 sm:block">{note}</span>}
      </Label>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}
