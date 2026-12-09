"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { isPinRole, type BRANCH_ROLES } from "@/lib/permissions";
import { PIN_LENGTH } from "@/lib/pin-format";
import { INPUT_CLASS } from "@/lib/ui";
import { SettingsField } from "../../settings-forms";

type Role = (typeof BRANCH_ROLES)[number];
// Mechanics first: a workshop has more of them than of anyone else.
const ROLE_OPTIONS: readonly Role[] = ["MECHANIC", "STOREKEEPER", "CLERK", "SALES"];

/**
 * The fields to add one person to a Branch. They follow the role: a Mechanic
 * or Storekeeper gets a PIN; a Clerk or Sales person gets an email login. A
 * PIN or password is typed as dots: it is never shown on the screen.
 */
export function AddStaffFields({ branchId }: { branchId: string }) {
  const t = useTranslations();
  const [role, setRole] = useState<Role>(ROLE_OPTIONS[0]!);
  const usesPin = isPinRole(role);

  return (
    <>
      <input type="hidden" name="branchId" value={branchId} />
      <SettingsField label={t("settings.staffName")}>
        <input name="name" required maxLength={80} autoComplete="off" className={INPUT_CLASS} />
      </SettingsField>
      <SettingsField label={t("settings.role")}>
        <select name="role" value={role} onChange={(event) => setRole(event.target.value as Role)} className={INPUT_CLASS}>
          {ROLE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {t(`roles.${option}`)}
            </option>
          ))}
        </select>
      </SettingsField>
      {usesPin ? (
        <SettingsField label={t("settings.pin")} hint={t("settings.signsInWithPin")} className="basis-full">
          <input
            name="pin"
            type="password"
            required
            inputMode="numeric"
            pattern={`\\d{${PIN_LENGTH}}`}
            maxLength={PIN_LENGTH}
            autoComplete="new-password"
            className={`${INPUT_CLASS} max-w-36 tracking-[0.3em]`}
          />
        </SettingsField>
      ) : (
        <>
          <SettingsField label={t("auth.email")} hint={t("settings.signsInWithEmail")} className="basis-full sm:basis-0">
            <input name="email" type="email" required autoComplete="off" className={INPUT_CLASS} />
          </SettingsField>
          <SettingsField label={t("settings.initialPassword")} hint={t("settings.passwordHint")} className="basis-full sm:basis-0">
            <input name="password" type="password" required minLength={10} autoComplete="new-password" className={INPUT_CLASS} />
          </SettingsField>
        </>
      )}
    </>
  );
}
