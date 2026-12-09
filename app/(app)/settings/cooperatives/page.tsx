import { getTranslations } from "next-intl/server";
import { INPUT_CLASS } from "@/lib/ui";
import { tenantContext } from "@/lib/session";
import { addCooperative } from "../actions";
import { AddGroup, SettingsField } from "../settings-forms";
import { ROW_RULE, SettingsCard, SettingsFrame } from "../settings-frame";

// The Workshop's Cooperatives: the organisations its cars belong to. A
// Manager adds one here; it then shows as a label on its cars.
export default async function CooperativesPage() {
  const { db } = await tenantContext("cooperative.manage");
  const t = await getTranslations("settings");
  const cooperatives = await db.cooperative.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { cars: true } } },
  });

  return (
    <SettingsFrame back={{ href: "/settings", label: t("title") }} title={t("cooperatives")} lede={t("cooperativesLinkHint")}>
      <SettingsCard>
        <AddGroup
          title={t("cooperativesList")}
          count={cooperatives.length}
          hint={t("cooperativesHint")}
          addLabel={t("addCooperative")}
          primary
          action={addCooperative}
          fields={
            <SettingsField label={t("cooperativeName")} className="max-w-96">
              <input name="name" required maxLength={80} placeholder={t("cooperativeNamePlaceholder")} className={INPUT_CLASS} />
            </SettingsField>
          }
        >
          {cooperatives.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t("cooperativesEmpty")}</p>
          ) : (
            <ul>
              {cooperatives.map((cooperative) => (
                <li key={cooperative.id} className={`${ROW_RULE} flex min-h-[60px] items-center justify-between gap-4 py-2.5`}>
                  <span className="min-w-0 truncate font-medium">{cooperative.name}</span>
                  <span className="flex-none text-sm text-muted-foreground">{t("carCount", { count: cooperative._count.cars })}</span>
                </li>
              ))}
            </ul>
          )}
        </AddGroup>
      </SettingsCard>
    </SettingsFrame>
  );
}
