import { Building2, Droplet, MapPin, MessageCircle, TabletSmartphone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { INPUT_CLASS } from "@/lib/ui";
import { oilChangeInterval } from "@/lib/oil-change";
import { tenantContext } from "@/lib/session";
import { addBranch } from "./actions";
import { AddGroup, SettingsField } from "./settings-forms";
import { SectionLink, SettingsCard, SettingsFrame, SettingsGroup, State } from "./settings-frame";

// The settings home: the sections in plain words, each with what it is set
// to now (DESIGN.md, Settings). Branches are listed directly, since staff,
// PINs and Tablets are on each Branch's own page.
export default async function SettingsPage() {
  const { db } = await tenantContext("branch.manage");
  const t = await getTranslations("settings");
  const workshop = await db.workshop.findFirst({ select: { name: true } });
  const branches = await db.branch.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, active: true, _count: { select: { staff: true } } },
  });
  const cooperatives = await db.cooperative.findMany({ select: { id: true } });
  const tablets = await db.tablet.findMany({ where: { revokedAt: null }, select: { id: true } });
  const intervalKm = await oilChangeInterval(db);
  // Not a secret: the account drivers are sent to. The LINE page checks it.
  const lineBasicId = process.env.LINE_OA_BASIC_ID?.trim();
  const unset = <span className="font-medium text-warn">{t("notSetYet")}</span>;

  return (
    <SettingsFrame title={t("title")} lede={workshop ? t("homeLede", { workshop: workshop.name }) : undefined}>
      <SettingsCard>
        <AddGroup
          title={t("branches")}
          count={branches.length}
          hint={t("branchesHint")}
          addLabel={t("addBranch")}
          action={addBranch}
          fields={
            <SettingsField label={t("branchName")} className="max-w-96">
              <input name="name" required maxLength={80} placeholder={t("branchNamePlaceholder")} className={INPUT_CLASS} />
            </SettingsField>
          }
        >
          {branches.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t("branchesEmpty")}</p>
          ) : (
            <ul>
              {branches.map((branch) => (
                <SectionLink
                  key={branch.id}
                  href={`/settings/branches/${branch.id}`}
                  icon={MapPin}
                  title={branch.name}
                  hint={t("staffCount", { count: branch._count.staff })}
                  dim={!branch.active}
                >
                  {!branch.active && <State tone="off">{t("closed")}</State>}
                </SectionLink>
              ))}
            </ul>
          )}
        </AddGroup>

        <SettingsGroup title={t("workshopWide")} hint={t("workshopWideHint")}>
          <ul>
            <SectionLink href="/settings/cooperatives" icon={Building2} title={t("cooperatives")} hint={t("cooperativesLinkHint")}>
              {cooperatives.length === 0 ? unset : t("cooperativeCount", { count: cooperatives.length })}
            </SectionLink>
            {/* The oil-change list links to /settings#oil-change. */}
            <SectionLink id="oil-change" href="/settings/oil-change" icon={Droplet} title={t("oilChange")} hint={t("oilChangeLinkHint")}>
              {intervalKm == null ? unset : t("everyKm", { km: intervalKm })}
            </SectionLink>
            <SectionLink href="/settings/line" icon={MessageCircle} title={t("line.link")} hint={t("line.linkHint")}>
              {lineBasicId || unset}
            </SectionLink>
            <SectionLink href="/tablet-setup" icon={TabletSmartphone} title={t("tablets")} hint={t("tabletsLinkHint")}>
              {t("tabletCount", { count: tablets.length })}
            </SectionLink>
          </ul>
        </SettingsGroup>
      </SettingsCard>
    </SettingsFrame>
  );
}
