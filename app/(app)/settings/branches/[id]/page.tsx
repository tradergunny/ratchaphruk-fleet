import { ArrowLeft, Store, TabletSmartphone, UserRoundPlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/blocks/avatar";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { INPUT_CLASS } from "@/lib/ui";
import { isLocale } from "@/i18n/config";
import { formatDate } from "@/lib/dates";
import { isPinRole } from "@/lib/permissions";
import { PIN_LENGTH } from "@/lib/pin-format";
import { tenantContext } from "@/lib/session";
import {
  renameBranchAction,
  revokeTabletAction,
  setBranchActiveAction,
  setPasswordAction,
  setPinAction,
  setStaffActiveAction,
} from "../../actions";
import { AddStaffForm } from "./add-staff-form";

// One Branch: its name, its staff with their PINs and logins, and its Tablets.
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

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <div className="flex flex-wrap items-center gap-3 px-2">
        <Link
          href="/settings"
          aria-label={t("common.back")}
          className="grid size-10 flex-none place-items-center rounded-full bg-card shadow-card hover:bg-muted"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{branch.name}</h1>
        {!branch.active && (
          <span className="rounded-full bg-card px-2.5 py-0.5 text-xs text-muted-foreground shadow-card">
            {t("settings.closed")}
          </span>
        )}
      </div>

      <section className="rounded-card bg-card p-2 shadow-card">
        <SectionTitle icon={UsersRound} title={t("settings.staff")} count={staff.length} className="px-4 pt-3 pb-2" />
        {staff.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">{t("settings.staffEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {staff.map((person) => {
              const usesPin = isPinRole(person.role);
              const locked = !!person.pinLockedUntil && person.pinLockedUntil > now;
              return (
                <li key={person.id} className="flex flex-col gap-3 px-4 py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <Avatar tone={person.active ? "holder" : "driver"} className="size-9" />
                    <span className={person.active ? "text-base font-semibold" : "text-base font-semibold text-muted-foreground line-through"}>
                      {person.name}
                    </span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-sm text-muted-foreground">{t(`roles.${person.role}`)}</span>
                    <span className="ml-auto text-sm text-muted-foreground">
                      {!person.active
                        ? t("settings.inactive")
                        : usesPin
                          ? locked
                            ? t("settings.pinLocked")
                            : person.pinSetAt
                              ? t("settings.pinSet", { date: formatDate(person.pinSetAt, locale, "short") })
                              : t("settings.pinMissing")
                          : (person.user?.email ?? "")}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                    {person.active &&
                      (usesPin ? (
                        <ActionForm
                          action={setPinAction}
                          submitLabel={person.pinSetAt ? t("settings.resetPin") : t("settings.setPin")}
                          variant="outline"
                          className="flex-1"
                        >
                          <input type="hidden" name="staffId" value={person.id} />
                          <Field label={t("settings.newPin")} className="max-w-36 min-w-28">
                            <input
                              name="pin"
                              required
                              inputMode="numeric"
                              pattern={`\\d{${PIN_LENGTH}}`}
                              maxLength={PIN_LENGTH}
                              autoComplete="off"
                              className={`${INPUT_CLASS} tracking-[0.3em]`}
                            />
                          </Field>
                        </ActionForm>
                      ) : (
                        <ActionForm
                          action={setPasswordAction}
                          submitLabel={t("settings.resetPassword")}
                          variant="outline"
                          className="flex-1"
                        >
                          <input type="hidden" name="staffId" value={person.id} />
                          <Field label={t("settings.newPassword")} className="max-w-64">
                            <input
                              name="password"
                              type="text"
                              required
                              minLength={10}
                              autoComplete="off"
                              className={INPUT_CLASS}
                            />
                          </Field>
                        </ActionForm>
                      ))}
                    <ActionForm
                      action={setStaffActiveAction}
                      submitLabel={person.active ? t("settings.deactivate") : t("settings.activate")}
                      variant={person.active ? "destructive" : "outline"}
                    >
                      <input type="hidden" name="staffId" value={person.id} />
                      <input type="hidden" name="active" value={String(!person.active)} />
                    </ActionForm>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {branch.active && (
        <section className="rounded-card bg-card px-6 py-5 shadow-card">
          <SectionTitle icon={UserRoundPlus} title={t("settings.addStaff")} className="mb-3" />
          <AddStaffForm branchId={branch.id} />
        </section>
      )}

      <section className="rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={TabletSmartphone} title={t("settings.tablets")} hint={t("settings.tabletsHint")} />
        {tablets.length === 0 ? (
          <p className="mt-3 text-muted-foreground">{t("tabletSetup.listEmpty")}</p>
        ) : (
          <ul className="mt-2 divide-y">
            {tablets.map((tablet) => (
              <li key={tablet.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{tablet.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {t("tabletSetup.pairedOn", { date: formatDate(tablet.createdAt, locale, "short") })}
                  </span>
                </span>
                <ActionForm action={revokeTabletAction} submitLabel={t("tabletSetup.revoke")} variant="destructive">
                  <input type="hidden" name="tabletId" value={tablet.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={Store} title={t("settings.branchName")} className="mb-3" />
        <ActionForm action={renameBranchAction} submitLabel={t("settings.rename")} variant="outline">
          <input type="hidden" name="branchId" value={branch.id} />
          <Field label={t("settings.branchName")}>
            <input name="name" required maxLength={80} defaultValue={branch.name} className={INPUT_CLASS} />
          </Field>
        </ActionForm>
        <div className="mt-5 border-t pt-4">
          <ActionForm
            action={setBranchActiveAction}
            submitLabel={branch.active ? t("settings.closeBranch") : t("settings.reopenBranch")}
            variant={branch.active ? "destructive" : "outline"}
          >
            <input type="hidden" name="branchId" value={branch.id} />
            <input type="hidden" name="active" value={String(!branch.active)} />
            {branch.active && (
              <p className="basis-full text-sm text-muted-foreground">{t("settings.closeBranchHint")}</p>
            )}
          </ActionForm>
        </div>
      </section>
    </div>
  );
}
