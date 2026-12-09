import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { INPUT_CLASS } from "@/lib/ui";
import { isLocale } from "@/i18n/config";
import { formatDate } from "@/lib/dates";
import { isPinRole } from "@/lib/permissions";
import { PIN_LENGTH } from "@/lib/pin-format";
import { tenantContext } from "@/lib/session";
import { cn } from "@/lib/utils";
import {
  addStaff,
  renameBranchAction,
  revokeTabletAction,
  setBranchActiveAction,
  setPasswordAction,
  setPinAction,
  setStaffActiveAction,
} from "../../actions";
import { ActionRow, AddGroup, SettingsField, type RowAction } from "../../settings-forms";
import { QUIET_BUTTON, SETTING_GRID, SettingName, SettingsCard, SettingsFrame, SettingsGroup, State, StatePill } from "../../settings-frame";
import { AddStaffFields } from "./add-staff-fields";

// A cell of the people table: a hairline above, the next column 12px away.
const CELL = "border-t py-2.5 pr-3 align-middle";

// One Branch (DESIGN.md, Settings): its name, its people as a table with how
// each signs in, its Tablets, and closing it, set apart. A PIN or password
// is never shown: only when a PIN was set.
export default async function BranchPage({ params }: PageProps<"/settings/branches/[id]">) {
  const { id } = await params;
  const { db } = await tenantContext("branch.manage");
  const [t, rawLocale] = await Promise.all([getTranslations(), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";

  const branch = await db.branch.findUnique({
    where: { id },
    select: { id: true, name: true, active: true },
  });
  if (!branch) notFound();

  const [staff, tablets] = await Promise.all([
    db.staff.findMany({
      where: { branchId: branch.id },
      orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        role: true,
        active: true,
        pinSetAt: true,
        pinLockedUntil: true,
        user: { select: { email: true } },
      },
    }),
    db.tablet.findMany({
      where: { branchId: branch.id, revokedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, createdAt: true },
    }),
  ]);
  const now = new Date();
  const branchId = <input type="hidden" name="branchId" value={branch.id} />;

  return (
    <SettingsFrame
      back={{ href: "/settings", label: t("settings.title") }}
      title={branch.name}
      aside={!branch.active && <StatePill tone="off">{t("settings.closed")}</StatePill>}
      lede={t("settings.branchLede")}
    >
      <SettingsCard>
        <SettingsGroup title={t("settings.branchInfo")} hint={t("settings.branchInfoHint")}>
          <ActionRow
            className={SETTING_GRID}
            actions={[
              {
                key: "rename",
                kind: "form",
                label: t("settings.rename"),
                submitLabel: t("common.save"),
                action: renameBranchAction,
                fields: (
                  <>
                    {branchId}
                    <SettingsField label={t("settings.branchName")} className="max-w-96">
                      <input name="name" required maxLength={80} defaultValue={branch.name} className={INPUT_CLASS} />
                    </SettingsField>
                  </>
                ),
              },
            ]}
          >
            <SettingName>{t("settings.branchName")}</SettingName>
            <span className="min-w-0 font-medium">{branch.name}</span>
          </ActionRow>
        </SettingsGroup>

        <AddGroup
          title={t("settings.staff")}
          count={staff.length}
          hint={t("settings.staffHint")}
          addLabel={branch.active ? t("settings.addStaff") : undefined}
          primary
          action={addStaff}
          fields={<AddStaffFields branchId={branch.id} />}
        >
          {staff.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t("settings.staffEmpty")}</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left text-[13px] text-muted-foreground [&>th]:pr-3 [&>th]:pb-2 [&>th]:font-normal">
                  <th scope="col">{t("settings.staffName")}</th>
                  <th scope="col" className="max-md:hidden">{t("settings.role")}</th>
                  <th scope="col" className="max-md:hidden">{t("settings.signsInWith")}</th>
                  <th scope="col" className="max-sm:hidden">{t("settings.status")}</th>
                  <th scope="col">
                    <span className="sr-only">{t("settings.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {staff.map((person) => {
                  const usesPin = isPinRole(person.role);
                  const locked = !!person.pinLockedUntil && person.pinLockedUntil > now;
                  const staffId = <input type="hidden" name="staffId" value={person.id} />;
                  const signIn = usesPin ? (
                    <>
                      PIN
                      {person.active && person.pinSetAt && (
                        <span className="ml-1.5 text-sm text-muted-foreground">
                          {t("settings.setOn", { date: formatDate(person.pinSetAt, locale, "short") })}
                        </span>
                      )}
                    </>
                  ) : (
                    (person.user?.email ?? "")
                  );
                  const state = !person.active ? (
                    <State tone="off">{t("settings.inactive")}</State>
                  ) : usesPin && locked ? (
                    <State tone="warn">{t("settings.pinLocked")}</State>
                  ) : usesPin && !person.pinSetAt ? (
                    <State tone="warn">{t("settings.pinMissing")}</State>
                  ) : (
                    <State tone="ok">{t("settings.active")}</State>
                  );
                  const actions: RowAction[] = !person.active
                    ? [
                        {
                          key: "activate",
                          kind: "direct",
                          label: t("settings.activate"),
                          action: setStaffActiveAction,
                          fields: (
                            <>
                              {staffId}
                              <input type="hidden" name="active" value="true" />
                            </>
                          ),
                        },
                      ]
                    : [
                        usesPin
                          ? {
                              key: "pin",
                              kind: "form",
                              label: person.pinSetAt ? t("settings.resetPin") : t("settings.setPin"),
                              action: setPinAction,
                              fields: (
                                <>
                                  {staffId}
                                  <SettingsField label={t("settings.newPin")} hint={t("settings.newPinHint")} className="max-w-64">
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
                                </>
                              ),
                            }
                          : {
                              key: "password",
                              kind: "form",
                              label: t("settings.resetPassword"),
                              action: setPasswordAction,
                              fields: (
                                <>
                                  {staffId}
                                  <SettingsField label={t("settings.newPassword")} hint={t("settings.passwordHint")} className="max-w-80">
                                    <input
                                      name="password"
                                      type="password"
                                      required
                                      minLength={10}
                                      autoComplete="new-password"
                                      className={INPUT_CLASS}
                                    />
                                  </SettingsField>
                                </>
                              ),
                            },
                        {
                          key: "deactivate",
                          kind: "confirm",
                          label: t("settings.deactivate"),
                          action: setStaffActiveAction,
                          question: t("settings.deactivateAsk", { name: person.name }),
                          detail: t("settings.deactivateDetail"),
                          fields: (
                            <>
                              {staffId}
                              <input type="hidden" name="active" value="false" />
                            </>
                          ),
                        },
                      ];
                  return (
                    <ActionRow key={person.id} as="tr" colSpan={5} actions={actions}>
                      <th scope="row" className={cn(CELL, "text-left", person.active ? "font-medium" : "font-normal text-muted-foreground")}>
                        {person.name}
                        {/* On a narrow screen the columns fold under the name. */}
                        <span className="block text-sm font-normal text-muted-foreground md:hidden">
                          {t(`roles.${person.role}`)} · {signIn}
                        </span>
                        <span className="block font-normal sm:hidden">{state}</span>
                      </th>
                      <td className={cn(CELL, "max-md:hidden", !person.active && "text-muted-foreground")}>{t(`roles.${person.role}`)}</td>
                      <td className={cn(CELL, "max-md:hidden [overflow-wrap:anywhere]", !person.active && "text-muted-foreground")}>{signIn}</td>
                      <td className={cn(CELL, "max-sm:hidden")}>{state}</td>
                    </ActionRow>
                  );
                })}
              </tbody>
            </table>
          )}
        </AddGroup>

        <SettingsGroup
          title={t("settings.tablets")}
          count={tablets.length}
          hint={t("settings.tabletsHint")}
          action={
            <Link href="/tablet-setup" className={QUIET_BUTTON}>
              {t("settings.toTablets")}
              <ChevronRight className="size-[18px] text-muted-foreground" strokeWidth={1.75} aria-hidden />
            </Link>
          }
        >
          {tablets.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t("tabletSetup.listEmpty")}</p>
          ) : (
            tablets.map((tablet) => (
              <ActionRow
                key={tablet.id}
                className={SETTING_GRID}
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
                <span className="min-w-0 font-medium max-sm:col-span-2">{tablet.name}</span>
                <span className="text-muted-foreground">
                  {t("tabletSetup.pairedOn", { date: formatDate(tablet.createdAt, locale, "short") })}
                </span>
              </ActionRow>
            ))
          )}
        </SettingsGroup>
      </SettingsCard>

      {/* Set apart: the one thing here that stops people working. */}
      <SettingsCard className="px-5 py-2.5 sm:px-8">
        <ActionRow
          className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5"
          actions={[
            branch.active
              ? {
                  key: "close",
                  kind: "confirm",
                  look: "danger",
                  label: t("settings.closeBranch"),
                  action: setBranchActiveAction,
                  question: t("settings.closeBranchAsk", { name: branch.name }),
                  detail: t("settings.closeBranchDetail", { count: staff.filter((person) => person.active).length }),
                  fields: (
                    <>
                      {branchId}
                      <input type="hidden" name="active" value="false" />
                    </>
                  ),
                }
              : {
                  key: "reopen",
                  kind: "direct",
                  look: "quiet",
                  label: t("settings.reopenBranch"),
                  action: setBranchActiveAction,
                  fields: (
                    <>
                      {branchId}
                      <input type="hidden" name="active" value="true" />
                    </>
                  ),
                },
          ]}
        >
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-base font-semibold">{branch.active ? t("settings.closeBranch") : t("settings.branchClosedTitle")}</h2>
            <p className="text-sm text-muted-foreground">{branch.active ? t("settings.closeBranchHint") : t("settings.branchClosedHint")}</p>
          </div>
        </ActionRow>
      </SettingsCard>
    </SettingsFrame>
  );
}
