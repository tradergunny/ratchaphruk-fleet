import { ArrowRight, ChevronDown, History, MessageCircle, Phone, UserRoundPen, UserRoundPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { Avatar } from "@/components/blocks/avatar";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { carLine } from "@/lib/car-make";
import type { CarSummary } from "@/lib/cars";
import { formatDate, todayInput, type DateLocale } from "@/lib/dates";
import { carHref } from "@/lib/nav";
import { formatPhone } from "@/lib/normalize";
import { INPUT_CLASS } from "@/lib/ui";
import { formatVisitNumber } from "@/lib/visit-number";
import {
  addRegularDriverAction,
  changeContractHolderAction,
  removeRegularDriverAction,
} from "./cars/actions";

// A way on from a search row: 44px high, for a finger on the Tablet.
const ROW_ACTION = "flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-medium whitespace-nowrap";

type Person = { id: string; name: string; phone: string | null; lineContact?: string | null };

/** Name, phone and LINE of one person, as the counter reads them. */
async function PersonLine({ person, lineLinked }: { person: Person; lineLinked: boolean }) {
  const t = await getTranslations("cars");
  return (
    <>
      <span className="flex flex-wrap items-center gap-2 font-semibold">
        {person.name}
        {lineLinked && <LineBadge />}
      </span>
      {(person.phone || person.lineContact) && (
        <span className="block text-sm text-muted-foreground">
          {person.phone && (
            <span className="inline-flex items-center gap-1">
              <Phone className="size-3.5" aria-hidden />
              <span className="sr-only">{t("phone")}</span>
              <a href={`tel:${person.phone}`} className="-my-2 inline-block py-2 tabular-nums hover:underline">{formatPhone(person.phone)}</a>
            </span>
          )}
          {person.phone && person.lineContact && " · "}
          {person.lineContact && `${t("line")} ${person.lineContact}`}
        </span>
      )}
    </>
  );
}

/**
 * Pick someone already known, or type a new person. A phone is not an
 * identity, so nothing is matched by it: the counter decides.
 */
async function PersonFields({ drivers }: { drivers: Person[] }) {
  const t = await getTranslations("cars");
  return (
    <>
      {drivers.length > 0 && (
        <Field label={t("existingPerson")} className="basis-full">
          <select name="driverId" defaultValue="" className={INPUT_CLASS}>
            <option value="">{t("newPersonOption")}</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>
                {driver.phone ? `${driver.name} · ${formatPhone(driver.phone)}` : driver.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {drivers.length > 0 && (
        <p className="basis-full text-sm font-medium text-muted-foreground">{t("orNewPerson")}</p>
      )}
      <Field label={t("personName")}>
        <input name="name" maxLength={80} autoComplete="off" className={INPUT_CLASS} />
      </Field>
      <Field label={t("personPhone")}>
        <input name="phone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" className={INPUT_CLASS} />
      </Field>
      <Field label={t("personLine")}>
        <input name="lineContact" maxLength={50} autoComplete="off" className={INPUT_CLASS} />
      </Field>
    </>
  );
}

/** A small pill that opens its form in place, full width. */
function Disclosure({ summary, hint, icon: Icon, children }: { summary: string; hint: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <details className="group rounded-full open:basis-full open:rounded-[16px] open:bg-muted">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 text-sm font-medium text-primary marker:hidden hover:bg-ground group-open:bg-transparent [&::-webkit-details-marker]:hidden">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        {summary}
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <p className="text-sm text-muted-foreground">{hint}</p>
        {children}
      </div>
    </details>
  );
}

/**
 * One car as the plate search shows it (DESIGN.md, the slim search row): the
 * plate, whose car it is and where it is now, with its two ways on (the
 * Visit, the history). Tapping the row opens its people, and the counter's
 * changes to them.
 */
export async function CarCard({
  car,
  drivers,
  locale,
  canManage,
  canOpen,
  canLink,
  openVisit,
  visitInReach,
  searched,
}: {
  car: CarSummary;
  drivers: Person[];
  locale: DateLocale;
  canManage: boolean;
  canOpen: boolean;
  /** May make a LINE link for the car's people (issue 28). */
  canLink: boolean;
  /** The car's open Visit at any Branch, if it is in a workshop now. */
  openVisit: { id: string; number: number; branchName: string } | null;
  /** The open Visit's page is in this person's reach. */
  visitInReach: boolean;
  /** What was typed in the plate box: the car's page leads back to it. */
  searched: string;
}) {
  const t = await getTranslations("cars");
  const tVisits = await getTranslations("visits");
  const tHistory = await getTranslations("carHistory");
  const tLine = await getTranslations("lineLink");
  const holder = car.contract;
  const linked = (driverId: string) => car.lineLinked.includes(driverId);
  const where = openVisit
    ? tVisits("inWorkshop", { branch: openVisit.branchName, number: formatVisitNumber(openVisit.number) })
    : null;

  return (
    <details className="group/car rounded-card bg-card shadow-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-3 rounded-card px-4 py-3.5 marker:hidden hover:bg-muted/60 sm:px-5 [&::-webkit-details-marker]:hidden">
        <PlateChip plate={car.plate} brand={car.brand} size="xl" province={car.province} />
        <span className="min-w-0 flex-1 basis-40">
          <span className={holder ? "block truncate font-semibold" : "block truncate text-muted-foreground"}>
            {holder ? holder.driver.name : t("noContractHolder")}
          </span>
          <span className="block truncate text-sm text-muted-foreground">
            {[car.cooperative.name, carLine(car)].filter(Boolean).join(" · ")}
          </span>
          {where && <span className="block text-sm font-medium text-ok">{where}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {openVisit
            ? visitInReach && (
                <Link href={`/visits/${openVisit.id}`} className={`${ROW_ACTION} bg-ok/10 text-ok hover:bg-ok/15`}>
                  {tHistory("openVisit")}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              )
            : canOpen && (
                // A plain link on purpose: an in-app navigation to /visits/new is
                // caught by the Visit side sheet's intercepting route
                // (@sheet/(.)visits/[id]), which looks for a Visit called "new"
                // and shows a 404.
                <a href={`/visits/new?car=${car.id}`} className={`${ROW_ACTION} fill-primary hover:brightness-105`}>
                  {tVisits("open")}
                  <ArrowRight className="size-4" aria-hidden />
                </a>
              )}
          <Link href={carHref(car.id, "home", { plate: searched })} className={`${ROW_ACTION} bg-muted hover:bg-ground`}>
            <History className="size-4" aria-hidden />
            {tHistory("link")}
          </Link>
          <span className="sr-only">{t("people")}</span>
          <ChevronDown className="size-5 flex-none text-faint transition-transform group-open/car:rotate-180" aria-hidden />
        </span>
      </summary>

      <div className="flex flex-col gap-4 border-t px-4 pt-4 pb-5 sm:px-5">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="mb-2 text-sm font-semibold text-muted-foreground">{t("contractHolder")}</dt>
            <dd className="flex items-start gap-3">
              <Avatar tone={holder ? "holder" : "empty"} />
              {holder ? (
                <span className="min-w-0 flex-1">
                  <PersonLine person={holder.driver} lineLinked={linked(holder.driver.id)} />
                  <span className="block text-sm text-muted-foreground">
                    {t("since", { date: formatDate(holder.startsOn, locale) })}
                  </span>
                </span>
              ) : (
                <span className="self-center text-muted-foreground">{t("noContractHolder")}</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="mb-2 text-sm font-semibold text-muted-foreground">{t("regularDrivers")}</dt>
            <dd>
              {car.regularDrivers.length === 0 ? (
                <span className="flex items-center gap-3 text-muted-foreground">
                  <Avatar tone="empty" />
                  {t("noRegularDrivers")}
                </span>
              ) : (
                <ul className="flex flex-col gap-3">
                  {car.regularDrivers.map((regular) => (
                    <li key={regular.id} className="flex items-start gap-3">
                      <Avatar tone="driver" />
                      <span className="min-w-0 flex-1">
                        <PersonLine person={regular.driver} lineLinked={linked(regular.driver.id)} />
                      </span>
                      {canManage && (
                        <ActionForm
                          action={removeRegularDriverAction}
                          submitLabel={t("removeRegularDriver")}
                          variant="outline"
                          className="flex-none"
                        >
                          <input type="hidden" name="regularDriverId" value={regular.id} />
                        </ActionForm>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>

        {(canManage || canLink) && (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {canManage && (
              <>
                <Disclosure
                  icon={UserRoundPen}
                  summary={holder ? t("changeContractHolder") : t("setContractHolder")}
                  hint={t("changeContractHolderHint")}
                >
                  <ActionForm action={changeContractHolderAction} submitLabel={holder ? t("changeContractHolder") : t("setContractHolder")}>
                    <input type="hidden" name="carId" value={car.id} />
                    <PersonFields drivers={drivers.filter((d) => d.id !== holder?.driver.id)} />
                    <Field label={t("startsOn")} className="max-w-48">
                      <input name="startsOn" type="date" required defaultValue={todayInput()} className={INPUT_CLASS} />
                    </Field>
                  </ActionForm>
                </Disclosure>
                <Disclosure icon={UserRoundPlus} summary={t("addRegularDriver")} hint={t("addRegularDriverHint")}>
                  <ActionForm action={addRegularDriverAction} submitLabel={t("addRegularDriver")}>
                    <input type="hidden" name="carId" value={car.id} />
                    <PersonFields drivers={drivers} />
                  </ActionForm>
                </Disclosure>
              </>
            )}
            {canLink && (
              <Link
                href={`/cars/${car.id}/line`}
                className="flex items-center gap-1.5 rounded-full bg-muted px-3.5 py-2 text-sm font-medium hover:bg-ground"
              >
                <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden />
                {tLine("link")}
              </Link>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
