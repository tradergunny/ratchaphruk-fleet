import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { INPUT_CLASS } from "@/lib/ui";
import { isLocale } from "@/i18n/config";
import { formatDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { resolveTablet, TABLET_COOKIE } from "@/lib/tablet";
import { revokeTabletAction } from "../settings/actions";
import { ActionRow, SaveForm, SettingsField } from "../settings/settings-forms";
import { SettingsCard, SettingsFrame, SettingsGroup } from "../settings/settings-frame";
import { openTablet, pairThisDevice, unpairThisDevice } from "./actions";

// Tablets, for a Manager (any Branch) or a Clerk (their own): set THIS device
// up as one, and see or revoke the ones in use. It wears the settings frame
// (DESIGN.md, Settings); only a Manager has a settings home to go back to.
export default async function TabletSetupPage() {
  const { session, db } = await tenantContext("tablet.manage");
  const [t, rawLocale, store] = await Promise.all([getTranslations(), getLocale(), cookies()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const [branches, tablets, thisDevice] = await Promise.all([
    // A Clerk's client returns only their own Branch.
    db.branch.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.tablet.findMany({
      where: { revokedAt: null },
      orderBy: [{ branchId: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, branchId: true, createdAt: true },
    }),
    resolveTablet(store.get(TABLET_COOKIE)?.value),
  ]);
  const branchName = new Map(branches.map((branch) => [branch.id, branch.name]));
  // This device only counts as "ours" if it belongs to this person's Workshop
  // and, for a Clerk, their Branch.
  const paired =
    thisDevice &&
    thisDevice.workshopId === session.workshopId &&
    tablets.some((tablet) => tablet.id === thisDevice.id)
      ? thisDevice
      : null;

  return (
    <SettingsFrame
      back={can(session.role, "branch.manage") ? { href: "/settings", label: t("settings.title") } : undefined}
      title={t("tabletSetup.title")}
      lede={t("tabletSetup.intro")}
    >
      <SettingsCard>
        {paired ? (
          <SettingsGroup
            title={t("tabletSetup.thisDevice")}
            hint={t("tabletSetup.pairedAs", { name: paired.name, branch: paired.branchName })}
            action={
              <form action={openTablet}>
                <button
                  type="submit"
                  className="fill-primary inline-flex h-10 items-center rounded-[12px] px-4 text-sm font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {t("tabletSetup.openTablet")}
                </button>
              </form>
            }
          >
            <ActionRow
              className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
              actions={[
                {
                  key: "unpair",
                  kind: "confirm",
                  label: t("tabletSetup.unpairShort"),
                  action: unpairThisDevice,
                  question: t("tabletSetup.unpair"),
                  detail: t("tabletSetup.unpairDetail"),
                },
              ]}
            >
              <span className="min-w-0 flex-1 basis-60 text-muted-foreground">{t("tabletSetup.unpairHint")}</span>
            </ActionRow>
          </SettingsGroup>
        ) : (
          <SettingsGroup title={t("tabletSetup.pairTitle")} hint={branches.length === 0 ? undefined : t("tabletSetup.pairHint")}>
            {branches.length === 0 ? (
              <p className="py-2 text-muted-foreground">{t("tabletSetup.noBranches")}</p>
            ) : (
              <SaveForm action={pairThisDevice} submitLabel={t("tabletSetup.pair")} tone="primary" className="pt-1">
                {session.branchId ? (
                  <input type="hidden" name="branchId" value={session.branchId} />
                ) : (
                  <SettingsField label={t("tabletSetup.branch")} className="max-w-72">
                    <select name="branchId" required className={INPUT_CLASS}>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </SettingsField>
                )}
                <SettingsField label={t("tabletSetup.name")} className="max-w-72">
                  <input name="name" required maxLength={80} placeholder={t("tabletSetup.namePlaceholder")} className={INPUT_CLASS} />
                </SettingsField>
              </SaveForm>
            )}
          </SettingsGroup>
        )}

        <SettingsGroup title={t("tabletSetup.listTitle")} count={tablets.length} hint={t("tabletSetup.listHint")}>
          {tablets.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t("tabletSetup.listEmpty")}</p>
          ) : (
            tablets.map((tablet) => (
              <ActionRow
                key={tablet.id}
                className="grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                actions={[
                  {
                    key: "revoke",
                    kind: "confirm",
                    label: t("tabletSetup.revokeThis"),
                    action: revokeTabletAction,
                    question: t("tabletSetup.revokeAsk", { name: tablet.name }),
                    detail: t("tabletSetup.revokeDetail"),
                    fields: <input type="hidden" name="tabletId" value={tablet.id} />,
                  },
                ]}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 font-medium">
                  {tablet.name}
                  {paired?.id === tablet.id && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-[13px] font-normal text-muted-foreground">
                      {t("tabletSetup.thisDevice")}
                    </span>
                  )}
                </span>
                <span className="max-sm:col-start-1 max-sm:text-sm max-sm:text-muted-foreground">{branchName.get(tablet.branchId) ?? ""}</span>
                <span className="text-muted-foreground max-sm:col-start-1 max-sm:text-sm">
                  {t("tabletSetup.pairedOn", { date: formatDate(tablet.createdAt, locale, "short") })}
                </span>
              </ActionRow>
            ))
          )}
        </SettingsGroup>
      </SettingsCard>
    </SettingsFrame>
  );
}
