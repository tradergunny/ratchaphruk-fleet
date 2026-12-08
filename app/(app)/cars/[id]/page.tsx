import { ArrowLeft, ArrowRight, Banknote, CalendarDays, CarFront, Gauge, History, MessageCircle, Store } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/blocks/avatar";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { Fact } from "@/components/blocks/fact";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { NOTE_MAX, openFlag } from "@/lib/abandoned-cars";
import { carHistory, type HistoryVisit } from "@/lib/car-history";
import { carStatus, daysIn } from "@/lib/car-status";
import { formatDate, type DateLocale } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { can } from "@/lib/permissions";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { flagAbandonedAction } from "../actions";

// The car's page (issue 25): one history across Contract Holders and
// Branches. The counter sees its people and prices; a Mechanic sees the work
// and parts, with no price and no names.
export default async function CarPage({ params }: PageProps<"/cars/[id]">) {
  const { session } = await tenantContext("car.history");
  const { id } = await params;
  const history = await carHistory(actorOf(session), id);
  if (!history) notFound();
  // Issue 33: whether the counter has told the office the driver seems to
  // have left this car. Null for anyone who may not flag one.
  const flag = await openFlag(actorOf(session), id);
  const mayFlag = can(session.role, "car.flagAbandoned");

  const [t, tCars, tLine, tFlag, rawLocale] = await Promise.all([
    getTranslations("carHistory"),
    getTranslations("cars"),
    getTranslations("lineLink"),
    getTranslations("abandoned"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const { car, contract, regularDrivers, lineLinked, lastMileageKm, visits } = history;
  // The Visit still open, at whichever Branch: the car's status now.
  const inWorkshop = visits.find((visit) => visit.closedAt == null);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <h1 className="flex flex-wrap items-center gap-3">
            <PlateChip plate={car.plate} size="xl" province={car.province} />
            <span className="sr-only">{t("title")}</span>
          </h1>
          {inWorkshop && (
            <CarStatusPill
              size="lg"
              status={carStatus({ ...inWorkshop, workCount: inWorkshop.work.length })}
              days={daysIn(inWorkshop.openedAt)}
            />
          )}
          <span className="ml-auto rounded-full bg-primary-soft px-3 py-1 text-sm font-medium text-primary-lo">
            {car.cooperative.name}
          </span>
        </div>
        <p className="flex items-center gap-2 text-lg">
          <Gauge className="size-5 text-muted-foreground" aria-hidden />
          {lastMileageKm != null ? t("lastMileage", { km: lastMileageKm.toLocaleString("en-US") }) : t("noMileage")}
        </p>

        {regularDrivers && (
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="mb-2 text-sm font-semibold text-muted-foreground">{tCars("contractHolder")}</dt>
              <dd className="flex items-start gap-3">
                <Avatar tone={contract ? "holder" : "empty"} />
                {contract ? (
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {contract.driver.name}
                      {lineLinked.includes(contract.driver.id) && <LineBadge />}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {tCars("since", { date: formatDate(contract.startsOn, locale) })}
                    </span>
                  </span>
                ) : (
                  <span className="self-center text-muted-foreground">{tCars("noContractHolder")}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="mb-2 text-sm font-semibold text-muted-foreground">{tCars("regularDrivers")}</dt>
              <dd>
                {regularDrivers.length === 0 ? (
                  <span className="flex items-center gap-3 text-muted-foreground">
                    <Avatar tone="empty" />
                    {tCars("noRegularDrivers")}
                  </span>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {regularDrivers.map((regular) => (
                      <li key={regular.id} className="flex items-center gap-3 font-semibold">
                        <Avatar tone="driver" />
                        <span className="flex flex-wrap items-center gap-2">
                          {regular.driver.name}
                          {lineLinked.includes(regular.driver.id) && <LineBadge />}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>
        )}
        {regularDrivers && can(session.role, "line.link") && (
          <Link
            href={`/cars/${car.id}/line`}
            className="flex items-center gap-1 self-start rounded-full bg-muted px-3 py-1.5 text-sm font-medium hover:bg-ground"
          >
            <MessageCircle className="size-4" aria-hidden />
            {tLine("link")}
          </Link>
        )}
      </section>

      {mayFlag &&
        (flag ? (
          <section role="status" className="flex flex-col gap-1 rounded-card bg-warn/10 px-5 py-4 text-warn sm:px-8">
            <p className="flex items-center gap-2 font-semibold">
              <CarFront className="size-5 flex-none" aria-hidden />
              {tFlag("flagged")}
            </p>
            <p className="text-sm">
              {tFlag("flaggedBy", { name: flag.flaggedByName, date: formatDate(flag.createdAt, locale, "short") })}
            </p>
            {flag.note && <p className="text-foreground">{flag.note}</p>}
          </section>
        ) : (
          <section className="flex flex-col gap-2 rounded-card bg-card px-5 py-4 shadow-card sm:px-8">
            <SectionTitle icon={CarFront} title={tFlag("title")} hint={tFlag("hint")} />
            <ActionForm action={flagAbandonedAction.bind(null, car.id)} submitLabel={tFlag("flag")} variant="outline">
              <Field label={tFlag("note")}>
                <input
                  name="note"
                  maxLength={NOTE_MAX}
                  placeholder={tFlag("notePlaceholder")}
                  className={`${INPUT_CLASS} h-10 font-normal`}
                />
              </Field>
            </ActionForm>
          </section>
        ))}

      <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <SectionTitle icon={History} title={t("visitsTitle", { count: visits.length })} hint={t("visitsHint")} />
        {visits.length === 0 ? (
          <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("noVisits")}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {visits.map((visit) => (
              <li key={visit.id}>
                <VisitEntry visit={visit} locale={locale} />
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

async function VisitEntry({ visit, locale }: { visit: HistoryVisit; locale: DateLocale }) {
  const t = await getTranslations("carHistory");
  const tVisits = await getTranslations("visits");
  const open = visit.closedAt == null;
  const coop = (payer: string) => payer === "COOPERATIVE";
  // Prices are absent, not zero, for a role that does not see them.
  const price = (satang: number | null | undefined) => (satang == null ? null : formatBaht(satang));

  return (
    <article className="flex flex-col gap-3 rounded-[16px] border border-border px-4 py-4">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-lg font-semibold tabular-nums">{formatVisitNumber(visit.number)}</span>
        <Fact icon={Store} label={visit.branchName} className="self-center font-medium" />
        <Fact
          icon={CalendarDays}
          className="self-center text-muted-foreground"
          label={
            t("openedOn", { date: formatDate(visit.openedAt, locale) }) +
            (visit.closedAt ? ` · ${t("closedOn", { date: formatDate(visit.closedAt, locale) })}` : "")
          }
        />
        <CarStatusPill
          className="ml-auto"
          status={carStatus({ ...visit, workCount: visit.work.length })}
          days={open ? daysIn(visit.openedAt) : undefined}
        />
      </header>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {(visit.mileageKm != null || visit.mileageMissingReason) && (
          <Fact
            icon={Gauge}
            label={
              visit.mileageKm != null
                ? t("mileage", { km: visit.mileageKm.toLocaleString("en-US") })
                : tVisits(`reasons.${visit.mileageMissingReason!}`)
            }
          />
        )}
        {visit.chargedName && <Fact icon={Banknote} label={t("charged", { name: visit.chargedName })} />}
      </p>
      <p className="font-medium">{visit.symptom}</p>

      {visit.noRepairReason ? (
        <p className="text-muted-foreground">{t("noRepair", { reason: visit.noRepairReason })}</p>
      ) : visit.work.length === 0 ? (
        <p className="text-muted-foreground">{t("noWork")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {visit.work.map((item) => (
            <li key={item.id} className="flex flex-col gap-0.5">
              <span className="flex flex-wrap items-baseline gap-2">
                <span className="flex-1 font-semibold">{item.title}</span>
                {coop(item.payer) && <CoopMark label={t("cooperativePays")} />}
                {price(item.priceSatang) && (
                  <span className={cn("tabular-nums", coop(item.payer) && "text-muted-foreground")}>
                    {price(item.priceSatang)}
                  </span>
                )}
              </span>
              {item.parts.map((part) => (
                <span key={part.lineId} className="flex flex-wrap items-baseline gap-2 pl-4 text-sm">
                  <span className="flex-1">
                    {t("part")}: {t("partLine", { name: part.name, quantity: part.quantity })}
                  </span>
                  {coop(part.payer) && !coop(item.payer) && <CoopMark label={t("cooperativePays")} />}
                  {price(part.totalSatang) && (
                    <span className={cn("tabular-nums", coop(part.payer) && "text-muted-foreground")}>
                      {price(part.totalSatang)}
                    </span>
                  )}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}

      {visit.photos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("photos", { count: visit.photos.length })}>
          {visit.photos.map((photo) => (
            <li key={photo.id}>
              <a href={`/photos/${photo.id}`} target="_blank" rel="noreferrer">
                {/* An authenticated image: served by /photos/[id] to this person only. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/photos/${photo.id}`}
                  alt=""
                  width={photo.width}
                  height={photo.height}
                  loading="lazy"
                  className="size-24 rounded-[12px] bg-muted object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}

      {(visit.owedSatang != null || visit.inReach) && (
        <footer className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          {price(visit.owedSatang) && (
            <span className="font-semibold">{t("owed", { amount: price(visit.owedSatang)! })}</span>
          )}
          {visit.inReach && (
            <Link
              href={`/visits/${visit.id}`}
              className="ml-auto flex items-center gap-1 font-medium text-primary hover:underline"
            >
              {t("openVisit")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </footer>
      )}
      {!visit.inReach && <p className="text-sm text-muted-foreground">{t("otherBranch")}</p>}
    </article>
  );
}

function CoopMark({ label }: { label: string }) {
  return (
    <span className="rounded-full border border-border px-2 text-xs font-medium whitespace-nowrap">{label}</span>
  );
}
