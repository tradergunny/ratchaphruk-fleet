import { CalendarDays, MapPin, MonitorSmartphone, TabletSmartphone } from "lucide-react";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { INPUT_CLASS } from "@/lib/ui";
import { Button } from "@/components/ui/button";
import { isLocale } from "@/i18n/config";
import { formatDate } from "@/lib/dates";
import { tenantContext } from "@/lib/session";
import { resolveTablet, TABLET_COOKIE } from "@/lib/tablet";
import { revokeTabletAction } from "../settings/actions";
import { openTablet, pairThisDevice, unpairThisDevice } from "./actions";

// Tablets, for a Manager (any Branch) or a Clerk (their own): set THIS device
// up as one, and see or revoke the ones in use.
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
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="px-2">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("tabletSetup.title")}</h1>
        <p className="mt-1 text-muted-foreground">{t("tabletSetup.intro")}</p>
      </div>

      <section className="rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={TabletSmartphone} title={t("tabletSetup.thisDevice")} className="mb-3" />
        {paired ? (
          <div className="flex flex-col gap-4">
            <p>{t("tabletSetup.pairedAs", { name: paired.name, branch: paired.branchName })}</p>
            <div className="flex flex-wrap gap-2.5">
              <form action={openTablet}>
                <Button type="submit" className="fill-primary h-10 px-4 hover:brightness-105">
                  {t("tabletSetup.openTablet")}
                </Button>
              </form>
              <ActionForm
                action={unpairThisDevice}
                submitLabel={t("tabletSetup.unpair")}
                variant="destructive"
              />
            </div>
          </div>
        ) : branches.length === 0 ? (
          <p className="text-muted-foreground">{t("tabletSetup.noBranches")}</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">{t("tabletSetup.pairHint")}</p>
            <ActionForm action={pairThisDevice} submitLabel={t("tabletSetup.pair")}>
              {session.branchId ? (
                <input type="hidden" name="branchId" value={session.branchId} />
              ) : (
                <Field label={t("tabletSetup.branch")}>
                  <select name="branchId" required className={INPUT_CLASS}>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={t("tabletSetup.name")}>
                <input
                  name="name"
                  required
                  maxLength={80}
                  placeholder={t("tabletSetup.namePlaceholder")}
                  className={INPUT_CLASS}
                />
              </Field>
            </ActionForm>
          </>
        )}
      </section>

      <section className="rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={MonitorSmartphone} title={t("tabletSetup.listTitle")} />
        {tablets.length === 0 ? (
          <p className="mt-2 text-muted-foreground">{t("tabletSetup.listEmpty")}</p>
        ) : (
          <ul className="mt-2 divide-y">
            {tablets.map((tablet) => (
              <li key={tablet.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {tablet.name}
                    {paired?.id === tablet.id && (
                      <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
                        {t("tabletSetup.thisDevice")}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                    <Fact icon={MapPin} label={branchName.get(tablet.branchId) ?? ""} />
                    <Fact icon={CalendarDays} label={t("tabletSetup.pairedOn", { date: formatDate(tablet.createdAt, locale, "short") })}>
                      {formatDate(tablet.createdAt, locale, "short")}
                    </Fact>
                  </span>
                </span>
                <ActionForm
                  action={revokeTabletAction}
                  submitLabel={t("tabletSetup.revoke")}
                  variant="destructive"
                >
                  <input type="hidden" name="tabletId" value={tablet.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
