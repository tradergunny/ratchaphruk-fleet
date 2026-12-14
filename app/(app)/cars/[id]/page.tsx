import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  CalendarCheck,
  CarFront,
  ChevronRight,
  Flag,
  FolderClosed,
  Fuel,
  Gauge,
  History,
  KeyRound,
  MessageCircle,
  Store,
  UserRound,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/blocks/avatar";
import { CarStatusPill } from "@/components/blocks/car-status-pill";
import { Fact } from "@/components/blocks/fact";
import { carLine } from "@/lib/car-make";
import { RailSection } from "@/components/blocks/rail-section";
import { SectionTitle } from "@/components/blocks/section-title";
import { ActionForm, Field } from "@/components/blocks/action-form";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { ABANDONED_FLAGS_PAUSED, NOTE_MAX, openFlag } from "@/lib/abandoned-cars";
import { carHistory, type HistoryVisit } from "@/lib/car-history";
import { carStatus, daysIn } from "@/lib/car-status";
import { formatDate, type DateLocale } from "@/lib/dates";
import { formatBaht } from "@/lib/money";
import { carFrom } from "@/lib/nav";
import { can, homePath } from "@/lib/permissions";
import { actorOf, tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { formatVisitNumber } from "@/lib/visit-number";
import { flagAbandonedAction } from "../actions";

// A small white button in the rail (DESIGN.md, the Two Sides Rule).
const RAIL_BUTTON = "flex h-11 w-fit items-center gap-1.5 rounded-[12px] bg-card px-3.5 text-[15px] font-medium hover:bg-card/70";

// The car's page (issue 25): one history across Contract Holders and
// Branches. The counter sees its people and prices; a Mechanic sees the work
// and parts, with no price and no names. Two sides (DESIGN.md, the Two Sides
// Rule): the Visits at the left, the car and its people in the rail.
export default async function CarPage({ params, searchParams }: PageProps<"/cars/[id]">) {
  const { session } = await tenantContext("car.history");
  const { id } = await params;
  const history = await carHistory(actorOf(session), id);
  if (!history) notFound();
  // Issue 33: whether the counter has told the office the driver seems to
  // have left this car. Null for anyone who may not flag one.
  // Paused (lib/abandoned-cars.ts): neither the flag nor the button shows.
  const flag = ABANDONED_FLAGS_PAUSED ? null : await openFlag(actorOf(session), id);
  const mayFlag = !ABANDONED_FLAGS_PAUSED && can(session.role, "car.flagAbandoned");

  const [t, tCars, tLine, tFlag, tNav, rawLocale] = await Promise.all([
    getTranslations("carHistory"),
    getTranslations("cars"),
    getTranslations("lineLink"),
    getTranslations("abandoned"),
    getTranslations("nav"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const { car, contract, regularDrivers, lineLinked, lastMileageKm, visits } = history;
  // The Visit still open, at whichever Branch: the car's status now.
  const inWorkshop = visits.find((visit) => visit.closedAt == null);
  const closed = visits.filter((visit) => visit !== inWorkshop);
  const canLink = regularDrivers != null && can(session.role, "line.link");

  // The way back, in words: the page is opened from the plate search, a
  // Visit and the office lists, and its link says which (lib/nav.ts).
  const query = await searchParams;
  const word = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const from = carFrom(query.from);
  const backVisit = from === "visit" ? visits.find((visit) => visit.id === word(query.visit) && visit.inReach) : undefined;
  const searched = word(query.plate).slice(0, 24);
  const atHome = homePath(session.role) === "/";
  const trail: { href: string; label: string; detail?: string } = backVisit
    ? { href: `/visits/${backVisit.id}`, label: t("trailVisit", { number: formatVisitNumber(backVisit.number) }) }
    : from === "office" && (can(session.role, "office.lists") || can(session.role, "office.export"))
      ? { href: "/office", label: tNav("office") }
      : from === "cars" && can(session.role, "cars.list")
        ? { href: "/cars", label: t("trailCars") }
      : atHome
        ? {
            href: searched ? `/?plate=${encodeURIComponent(searched)}` : "/",
            label: tNav("home"),
            detail: searched ? t("trailSearch", { plate: searched }) : undefined,
          }
        : { href: homePath(session.role), label: t("back") };

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      <header className="flex flex-col gap-1 px-1 sm:px-2">
        <Link
          href={trail.href}
          className="flex min-h-11 w-fit items-center gap-1.5 text-[15px] font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-[18px]" aria-hidden />
          {trail.label}
          {trail.detail && (
            <>
              <ChevronRight className="size-4 text-faint" aria-hidden />
              {trail.detail}
            </>
          )}
        </Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">
            {t("title")}
            <PlateChip plate={car.plate} brand={car.brand} size="xl" province={car.province} />
          </h1>
          {inWorkshop && (
            <CarStatusPill
              size="lg"
              onGround
              status={carStatus({ ...inWorkshop, workCount: inWorkshop.work.length })}
              days={daysIn(inWorkshop.openedAt)}
            />
          )}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {mayFlag && flag && (
            <section role="status" className="flex flex-col gap-1 rounded-card bg-warn/10 px-5 py-4 text-warn sm:px-7">
              <p className="flex items-center gap-2 font-semibold">
                <CarFront className="size-5 flex-none" aria-hidden />
                {tFlag("flagged")}
              </p>
              <p className="text-sm">
                {tFlag("flaggedBy", { name: flag.flaggedByName, date: formatDate(flag.createdAt, locale, "short") })}
              </p>
              {flag.note && <p className="text-foreground">{flag.note}</p>}
            </section>
          )}

          <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-6 shadow-card sm:px-7">
            <SectionTitle icon={History} title={t("visitsTitle", { count: visits.length })} hint={t("visitsHint")} />
            {visits.length === 0 && (
              <p className="rounded-[16px] bg-muted px-4 py-4 text-muted-foreground">{t("noVisits")}</p>
            )}
            {/* Where the car is now comes before anything to read. */}
            {inWorkshop && (
              <div className="flex flex-col gap-3">
                <p className="flex items-center gap-2 rounded-[14px] bg-ok/10 px-4 py-2.5 font-medium text-ok">
                  <CarFront className="size-5 flex-none" strokeWidth={1.75} aria-hidden />
                  {t("stillOpen")}
                </p>
                <VisitEntry visit={inWorkshop} locale={locale} />
              </div>
            )}
            {closed.length > 0 && (
              <ol className={cn("divide-y", inWorkshop && "border-t")}>
                {closed.map((visit) => (
                  <li key={visit.id} className="py-5 first:pt-1 last:pb-0">
                    <VisitEntry visit={visit} locale={locale} />
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* The car, to read: flat on a darker grey, no lift. */}
        <aside aria-label={t("thisCar")} className="flex min-w-0 flex-col gap-4 rounded-card bg-foreground/[0.055] p-4">
          <RailSection icon={CarFront} title={t("thisCar")}>
            <div className="flex flex-col gap-2">
              <Fact icon={Building2} label={car.cooperative.name} />
              {(car.brand || carLine(car)) && (
                <Fact icon={Fuel} label={[car.brand, carLine(car)].filter(Boolean).join(" · ")} />
              )}
              {car.portfolio && <Fact icon={FolderClosed} label={t("portfolio", { name: car.portfolio })} />}
              {car.rentalStatus && <Fact icon={KeyRound} label={t("rentalStatus", { status: car.rentalStatus })} />}
              <Fact
                icon={Gauge}
                className={lastMileageKm == null ? "text-muted-foreground" : "tabular-nums"}
                label={lastMileageKm != null ? t("lastMileage", { km: lastMileageKm.toLocaleString("en-US") }) : t("noMileage")}
              />
              {car.listReadOn && (
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {t("listReadOn", { date: formatDate(car.listReadOn, locale, "short") })}
                </p>
              )}
            </div>
          </RailSection>

          {regularDrivers && (
            <>
              <RailSection icon={UserRound} title={tCars("contractHolder")}>
                <div className="flex items-start gap-3">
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
                </div>
              </RailSection>
              <RailSection icon={UsersRound} title={tCars("regularDrivers")}>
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
              </RailSection>
            </>
          )}

          {(canLink || (mayFlag && !flag)) && (
            <div className="flex flex-wrap gap-2 border-t border-foreground/10 pt-4">
              {canLink && (
                <Link href={`/cars/${car.id}/line`} className={RAIL_BUTTON}>
                  <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden />
                  {tLine("link")}
                </Link>
              )}
              {/* Rare, so it waits behind a small button (issue 33). */}
              {mayFlag && !flag && (
                <details className="open:basis-full">
                  <summary className={`${RAIL_BUTTON} cursor-pointer list-none marker:hidden [&::-webkit-details-marker]:hidden`}>
                    <Flag className="size-4" strokeWidth={1.75} aria-hidden />
                    {tFlag("open")}
                  </summary>
                  <div className="mt-3 flex flex-col gap-2">
                    <div>
                      <p className="font-semibold">{tFlag("title")}</p>
                      <p className="text-sm text-muted-foreground">{tFlag("hint")}</p>
                    </div>
                    <ActionForm action={flagAbandonedAction.bind(null, car.id)} submitLabel={tFlag("flag")} variant="outline">
                      <Field label={tFlag("note")} className="basis-full">
                        <input
                          name="note"
                          maxLength={NOTE_MAX}
                          placeholder={tFlag("notePlaceholder")}
                          className={`${INPUT_CLASS} h-10 font-normal`}
                        />
                      </Field>
                    </ActionForm>
                  </div>
                </details>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** One Visit in the history: when and what first, then its number and Branch. */
async function VisitEntry({ visit, locale }: { visit: HistoryVisit; locale: DateLocale }) {
  const t = await getTranslations("carHistory");
  const tVisits = await getTranslations("visits");
  const open = visit.closedAt == null;
  const coop = (payer: string) => payer === "COOPERATIVE";
  // Prices are absent, not zero, for a role that does not see them.
  const price = (satang: number | null | undefined) => (satang == null ? null : formatBaht(satang));

  return (
    <article className="flex flex-col gap-2.5">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-lg leading-snug">
            <span className="font-semibold tabular-nums">{formatDate(visit.openedAt, locale)}</span>
            <span className="font-medium">{visit.symptom}</span>
          </h3>
          {/* The open Visit's status is already in the page's heading. */}
          {!open && <CarStatusPill status={carStatus({ ...visit, workCount: visit.work.length })} />}
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="tabular-nums">{formatVisitNumber(visit.number)}</span>
          <Fact icon={Store} label={visit.branchName} />
          {visit.closedAt && <Fact icon={CalendarCheck} label={t("closedOn", { date: formatDate(visit.closedAt, locale) })} />}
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
      </header>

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
        <footer className="flex flex-wrap items-center gap-3">
          {price(visit.owedSatang) && (
            <span className="font-semibold">{t("owed", { amount: price(visit.owedSatang)! })}</span>
          )}
          {visit.inReach &&
            (open ? (
              // The page's one filled button: the car is here, so its Visit is the next step.
              <Link
                href={`/visits/${visit.id}`}
                className="ml-auto flex h-12 items-center gap-2 rounded-[14px] fill-primary px-5 text-base font-medium hover:brightness-105"
              >
                {t("openVisit")}
                <ArrowRight className="size-5" aria-hidden />
              </Link>
            ) : (
              <Link
                href={`/visits/${visit.id}`}
                className="ml-auto flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
              >
                {t("openVisit")}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ))}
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
