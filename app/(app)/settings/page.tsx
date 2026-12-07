import { Building2, CarFront, ChevronRight, Droplet, MapPin, MessageCircle, Plus, Store } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { INPUT_CLASS } from "@/lib/ui";
import { oilChangeInterval } from "@/lib/oil-change";
import { tenantContext } from "@/lib/session";
import { addBranch, addCooperative, setOilChangeIntervalAction, setOilChangeTypesAction } from "./actions";

// The Manager's settings: the Workshop's Branches and Cooperatives, the
// check of its LINE account, and the oil change (issue 31). Staff, PINs and
// Tablets are on each Branch's own page.
export default async function SettingsPage() {
  const { db } = await tenantContext("branch.manage");
  const t = await getTranslations("settings");
  const tOil = await getTranslations("oilChange");
  const branches = await db.branch.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: { id: true, name: true, active: true, _count: { select: { staff: true } } },
  });
  const cooperatives = await db.cooperative.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, _count: { select: { cars: true } } },
  });
  const intervalKm = await oilChangeInterval(db);
  // Active Repair Types, and any retired one still marked, so it can be unmarked.
  const repairTypes = await db.repairType.findMany({
    where: { OR: [{ active: true }, { countsAsOilChange: true }] },
    orderBy: [{ group: { position: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, countsAsOilChange: true, group: { select: { name: true } } },
  });
  const groups = [...new Set(repairTypes.map((type) => type.group.name))];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <h1 className="px-2 text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>

      <section className="rounded-card bg-card p-2 shadow-card">
        <SectionTitle icon={Store} title={t("branches")} className="px-4 pt-3 pb-2" />
        {branches.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">{t("branchesEmpty")}</p>
        ) : (
          <ul>
            {branches.map((branch) => (
              <li key={branch.id}>
                <Link
                  href={`/settings/branches/${branch.id}`}
                  className="flex items-center gap-3 rounded-[16px] px-4 py-3 hover:bg-muted"
                >
                  <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-muted text-muted-foreground">
                    <MapPin className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{branch.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {t("staffCount", { count: branch._count.staff })}
                    </span>
                  </span>
                  {!branch.active && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                      {t("closed")}
                    </span>
                  )}
                  <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-card bg-card p-2 shadow-card">
        <Link href="/settings/line" className="flex items-center gap-3 rounded-[16px] px-4 py-3.5 hover:bg-muted">
          <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-ok/10 text-ok">
            <MessageCircle className="size-5" strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold">{t("line.link")}</span>
            <span className="block text-sm text-muted-foreground">{t("line.linkHint")}</span>
          </span>
          <ChevronRight className="size-5 flex-none text-faint" aria-hidden />
        </Link>
      </section>

      <section className="rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={Plus} title={t("addBranch")} className="mb-3" />
        <ActionForm action={addBranch} submitLabel={t("addBranch")}>
          <Field label={t("branchName")}>
            <input
              name="name"
              required
              maxLength={80}
              placeholder={t("branchNamePlaceholder")}
              className={INPUT_CLASS}
            />
          </Field>
        </ActionForm>
      </section>

      <section id="oil-change" className="flex flex-col gap-4 rounded-card bg-card px-6 py-5 shadow-card">
        <SectionTitle icon={Droplet} title={tOil("settingsTitle")} hint={tOil("settingsHint")} />
        <ActionForm action={setOilChangeIntervalAction} submitLabel={tOil("saveInterval")}>
          <Field label={tOil("interval")} hint={tOil("intervalHint")}>
            <input
              name="intervalKm"
              inputMode="numeric"
              defaultValue={intervalKm ?? ""}
              placeholder={tOil("intervalPlaceholder")}
              className={INPUT_CLASS}
            />
          </Field>
        </ActionForm>
        <ActionForm action={setOilChangeTypesAction} submitLabel={tOil("saveTypes")} className="flex-col items-start">
          <fieldset className="flex w-full flex-col gap-2">
            <legend className="text-sm font-medium">{tOil("types")}</legend>
            <p className="text-sm text-muted-foreground">{tOil("typesHint")}</p>
            {groups.map((group) => (
              <div key={group} className="flex flex-col gap-1">
                <p className="pt-1 text-xs font-semibold text-muted-foreground">{group}</p>
                {repairTypes
                  .filter((type) => type.group.name === group)
                  .map((type) => (
                    <label key={type.id} className="flex items-center gap-2.5 py-0.5">
                      <input
                        type="checkbox"
                        name="repairTypeId"
                        value={type.id}
                        defaultChecked={type.countsAsOilChange}
                        className="size-4 accent-primary"
                      />
                      {type.name}
                    </label>
                  ))}
              </div>
            ))}
          </fieldset>
        </ActionForm>
      </section>

      <section className="rounded-card bg-card p-2 shadow-card">
        <SectionTitle icon={Building2} title={t("cooperatives")} hint={t("cooperativesHint")} className="px-4 pt-3 pb-2" />
        {cooperatives.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground">{t("cooperativesEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {cooperatives.map((cooperative) => (
              <li key={cooperative.id} className="flex items-center gap-3 px-4 py-3.5">
                <span className="min-w-0 flex-1 truncate text-base font-semibold">{cooperative.name}</span>
                <Fact icon={CarFront} label={t("carCount", { count: cooperative._count.cars })} className="text-sm text-muted-foreground" />
              </li>
            ))}
          </ul>
        )}
        <div className="px-4 pt-2 pb-4">
          <ActionForm action={addCooperative} submitLabel={t("addCooperative")}>
            <Field label={t("cooperativeName")}>
              <input
                name="name"
                required
                maxLength={80}
                placeholder={t("cooperativeNamePlaceholder")}
                className={INPUT_CLASS}
              />
            </Field>
          </ActionForm>
        </div>
      </section>
    </div>
  );
}
