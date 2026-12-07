"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Field } from "@/components/blocks/action-form";
import { Button } from "@/components/ui/button";
import { INPUT_CLASS } from "@/lib/ui";
import { makeAppointmentAction, type MakeState } from "../actions";

const HALVES = ["MORNING", "AFTERNOON"] as const;

/**
 * The booking form (issue 29). The fields are held in state so a refused
 * submit keeps what was typed.
 */
export function MakeAppointmentForm({
  carId,
  today,
  repairTypes,
  branches,
  initialRepairTypeId = "",
}: {
  carId: string;
  /** Today in Bangkok, "YYYY-MM-DD". */
  today: string;
  repairTypes: { id: string; name: string; group: string }[];
  /** For a Manager, who chooses the Branch. Null for everyone else. */
  branches: { id: string; name: string }[] | null;
  /** A Repair Type picked to start with: the oil change, from the due list (issue 31). */
  initialRepairTypeId?: string;
}) {
  const t = useTranslations();
  const [state, action, pending] = useActionState<MakeState, FormData>(makeAppointmentAction, {});
  const [day, setDay] = useState(today);
  const [half, setHalf] = useState<string>("MORNING");
  const [repairTypeId, setRepairTypeId] = useState(
    repairTypes.some((type) => type.id === initialRepairTypeId) ? initialRepairTypeId : "",
  );
  const [work, setWork] = useState("");
  const [problem, setProblem] = useState("");
  const [branchId, setBranchId] = useState(branches?.length === 1 ? branches[0]!.id : "");
  const groups = [...new Set(repairTypes.map((type) => type.group))];

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="carId" value={carId} />
      <div className="grid gap-4 sm:grid-cols-2">
        {branches && (
          <Field label={t("appointments.branch")} className="sm:col-span-2">
            <select name="branchId" value={branchId} onChange={(e) => setBranchId(e.target.value)} required className={INPUT_CLASS}>
              <option value="" disabled>
                {t("appointments.chooseBranch")}
              </option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("appointments.day")}>
          <input type="date" name="day" value={day} min={today} onChange={(e) => setDay(e.target.value)} required className={INPUT_CLASS} />
        </Field>
        <fieldset className="flex flex-col gap-1 text-sm font-medium">
          <legend className="mb-1">{t("appointments.half")}</legend>
          <div className="flex gap-2">
            {HALVES.map((value) => (
              <label
                key={value}
                className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-[12px] border text-base font-normal ${half === value ? "border-primary bg-primary/10 font-medium text-primary" : "border-input"}`}
              >
                <input
                  type="radio"
                  name="half"
                  value={value}
                  checked={half === value}
                  onChange={() => setHalf(value)}
                  className="sr-only"
                />
                {t(`appointments.halves.${value}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t("appointments.work")}>
          <select name="repairTypeId" value={repairTypeId} onChange={(e) => setRepairTypeId(e.target.value)} className={INPUT_CLASS}>
            <option value="">{t("appointments.chooseWork")}</option>
            {groups.map((group) => (
              <optgroup key={group} label={group}>
                {repairTypes
                  .filter((type) => type.group === group)
                  .map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label={t("appointments.typeWork")}>
          <input
            name="work"
            value={work}
            onChange={(e) => setWork(e.target.value)}
            disabled={repairTypeId !== ""}
            required={repairTypeId === ""}
            maxLength={120}
            autoComplete="off"
            placeholder={t("appointments.typeWorkPlaceholder")}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label={t("appointments.problemLabel")} className="sm:col-span-2">
          <textarea
            name="problem"
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={t("appointments.problemPlaceholder")}
            className={`${INPUT_CLASS} h-auto py-2`}
          />
        </Field>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-bad">
          {t(`errors.${state.error}`)}
        </p>
      )}
      <Button type="submit" disabled={pending} className="h-12 self-end px-6 text-base fill-primary hover:brightness-105">
        {pending ? t("common.saving") : t("appointments.save")}
      </Button>
    </form>
  );
}
