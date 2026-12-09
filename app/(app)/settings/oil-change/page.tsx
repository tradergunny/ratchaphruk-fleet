import { getTranslations } from "next-intl/server";
import { INPUT_CLASS } from "@/lib/ui";
import { oilChangeInterval } from "@/lib/oil-change";
import { tenantContext } from "@/lib/session";
import { setOilChangeIntervalAction, setOilChangeTypesAction } from "../actions";
import { ActionRow, SettingsField } from "../settings-forms";
import { SETTING_GRID, SettingName, SettingsCard, SettingsFrame, SettingsGroup } from "../settings-frame";
import { TypesForm } from "./types-form";

// The oil change (issue 31): after how many kilometres a car is due, and
// which Repair Types count as one. Two settings, saved one at a time.
export default async function OilChangeSettingsPage() {
  const { db } = await tenantContext("workshop.settings");
  const t = await getTranslations("settings");
  const tOil = await getTranslations("oilChange");
  const tCommon = await getTranslations("common");
  const intervalKm = await oilChangeInterval(db);
  // Active Repair Types, and any retired one still marked, so it can be unmarked.
  const repairTypes = await db.repairType.findMany({
    where: { OR: [{ active: true }, { countsAsOilChange: true }] },
    orderBy: [{ group: { position: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, countsAsOilChange: true, group: { select: { name: true } } },
  });
  const groups = [...new Set(repairTypes.map((type) => type.group.name))];

  return (
    <SettingsFrame back={{ href: "/settings", label: t("title") }} title={t("oilChange")} lede={t("oilChangeLinkHint")}>
      <SettingsCard>
        <SettingsGroup title={t("oilInterval")} hint={tOil("settingsHint")}>
          <ActionRow
            className={SETTING_GRID}
            actions={[
              {
                key: "interval",
                kind: "form",
                label: intervalKm == null ? t("setValue") : t("change"),
                submitLabel: tCommon("save"),
                action: setOilChangeIntervalAction,
                fields: (
                  <SettingsField label={tOil("interval")} hint={tOil("intervalHint")} className="max-w-72">
                    <input
                      name="intervalKm"
                      inputMode="numeric"
                      defaultValue={intervalKm ?? ""}
                      placeholder={tOil("intervalPlaceholder")}
                      className={INPUT_CLASS}
                    />
                  </SettingsField>
                ),
              },
            ]}
          >
            <SettingName>{tOil("interval")}</SettingName>
            {intervalKm == null ? (
              <span className="font-medium text-warn">{t("notSetYet")}</span>
            ) : (
              <span className="font-medium">{t("everyKm", { km: intervalKm })}</span>
            )}
          </ActionRow>
        </SettingsGroup>

        <SettingsGroup title={tOil("types")} hint={tOil("typesHint")}>
          <TypesForm action={setOilChangeTypesAction} submitLabel={tOil("saveTypes")}>
            <div className="grid w-full gap-x-8 gap-y-5 sm:grid-cols-2">
              {groups.map((group) => (
                <fieldset key={group} className="flex min-w-0 flex-col">
                  <legend className="pb-1 text-[13px] text-muted-foreground">{group}</legend>
                  {repairTypes
                    .filter((type) => type.group.name === group)
                    .map((type) => (
                      <label key={type.id} className="flex min-h-9 items-center gap-2.5">
                        <input
                          type="checkbox"
                          name="repairTypeId"
                          value={type.id}
                          defaultChecked={type.countsAsOilChange}
                          className="size-4 flex-none accent-primary"
                        />
                        {type.name}
                      </label>
                    ))}
                </fieldset>
              ))}
            </div>
          </TypesForm>
        </SettingsGroup>
      </SettingsCard>
    </SettingsFrame>
  );
}
