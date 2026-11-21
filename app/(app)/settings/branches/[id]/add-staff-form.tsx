"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { isPinRole, type BRANCH_ROLES } from "@/lib/permissions";
import { PIN_LENGTH } from "@/lib/pin-format";
import { INPUT_CLASS } from "@/lib/ui";
import { addStaff } from "../../actions";

type Role = (typeof BRANCH_ROLES)[number];
// Mechanics first: a workshop has more of them than of anyone else.
const ROLE_OPTIONS: readonly Role[] = ["MECHANIC", "STOREKEEPER", "CLERK", "SALES"];
const FIRST_ROLE = ROLE_OPTIONS[0]!;

/**
 * Add one person to a Branch. The fields follow the role: a Mechanic or
 * Storekeeper gets a PIN; a Clerk or Sales person gets an email login.
 */
export function AddStaffForm({ branchId }: { branchId: string }) {
  const t = useTranslations();
  const [role, setRole] = useState<Role>(FIRST_ROLE);
  const usesPin = isPinRole(role);
  // Clearing the form puts the picker back on its first option; the fields
  // below it must follow.
  const onSuccess = useCallback(() => setRole(FIRST_ROLE), []);

  return (
    <ActionForm action={addStaff} submitLabel={t("settings.addStaff")} onSuccess={onSuccess}>
      <input type="hidden" name="branchId" value={branchId} />
      <Field label={t("settings.staffName")}>
        <input name="name" required maxLength={80} autoComplete="off" className={INPUT_CLASS} />
      </Field>
      <Field label={t("settings.role")}>
        <select
          name="role"
          value={role}
          onChange={(event) => setRole(event.target.value as Role)}
          className={INPUT_CLASS}
        >
          {ROLE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {t(`roles.${option}`)}
            </option>
          ))}
        </select>
      </Field>
      {usesPin ? (
        <Field label={t("settings.pin")} hint={t("settings.signsInWithPin")} className="basis-full">
          <input
            name="pin"
            required
            inputMode="numeric"
            pattern={`\\d{${PIN_LENGTH}}`}
            maxLength={PIN_LENGTH}
            autoComplete="off"
            className={`${INPUT_CLASS} max-w-40 tracking-[0.3em]`}
          />
        </Field>
      ) : (
        <>
          <Field label={t("auth.email")} hint={t("settings.signsInWithEmail")}>
            <input name="email" type="email" required autoComplete="off" className={INPUT_CLASS} />
          </Field>
          <Field label={t("settings.initialPassword")} hint={t("settings.passwordHint")}>
            <input
              name="password"
              type="text"
              required
              minLength={10}
              autoComplete="off"
              className={INPUT_CLASS}
            />
          </Field>
        </>
      )}
    </ActionForm>
  );
}
