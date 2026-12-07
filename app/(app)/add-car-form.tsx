import { getTranslations } from "next-intl/server";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { INPUT_CLASS } from "@/lib/ui";
import { createCarAction } from "./cars/actions";

/** Add the car the search did not find, with no Contract Holder (issue 13). */
export async function AddCarForm({
  plate,
  cooperatives,
}: {
  plate: string;
  cooperatives: { id: string; name: string }[];
}) {
  const t = await getTranslations("cars");
  if (cooperatives.length === 0) {
    return <p className="text-muted-foreground">{t("noCooperatives")}</p>;
  }
  return (
    <ActionForm action={createCarAction} submitLabel={t("addCar")}>
      <Field label={t("plate")}>
        <input name="plate" required defaultValue={plate} maxLength={24} autoComplete="off" className={INPUT_CLASS} />
      </Field>
      <Field label={t("province")}>
        <input name="province" maxLength={40} autoComplete="off" className={INPUT_CLASS} />
      </Field>
      <Field label={t("cooperative")}>
        <select name="cooperativeId" required defaultValue={cooperatives.length === 1 ? cooperatives[0]!.id : ""} className={INPUT_CLASS}>
          <option value="" disabled>
            {t("chooseCooperative")}
          </option>
          {cooperatives.map((cooperative) => (
            <option key={cooperative.id} value={cooperative.id}>
              {cooperative.name}
            </option>
          ))}
        </select>
      </Field>
    </ActionForm>
  );
}
