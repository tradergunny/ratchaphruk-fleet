import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import { carLine } from "@/lib/car-make";
import { carListFacets, CARS_PAGE_SIZE, listCars, type CarListFilter } from "@/lib/cars";
import { carHref } from "@/lib/nav";
import { formatPhone } from "@/lib/normalize";
import { tenantContext } from "@/lib/session";
import { INPUT_CLASS } from "@/lib/ui";
import { cn } from "@/lib/utils";

const FIELD = cn(INPUT_CLASS, "h-11 w-full text-foreground");
const FILTERS = ["search", "cooperative", "portfolio", "brand", "status"] as const;

// Every car the Workshop holds (M9 decision 49; DESIGN.md, The list of every
// car). The plate search finds one car; this is where the whole list is
// read, narrowed by Rental status, Cooperative, Portfolio and maker. It
// names each car's Renter, so only the counter and the Manager open it.
export default async function CarsPage({ searchParams }: PageProps<"/cars">) {
  const { db } = await tenantContext("cars.list");
  const [t, query] = await Promise.all([getTranslations("carList"), searchParams]);
  const word = (key: string) => (typeof query[key] === "string" ? (query[key] as string).trim().slice(0, 80) : "");
  const chosen = Object.fromEntries(FILTERS.map((key) => [key, word(key)])) as Record<(typeof FILTERS)[number], string>;
  const filter: CarListFilter = {
    search: chosen.search,
    cooperativeId: chosen.cooperative,
    portfolio: chosen.portfolio,
    brand: chosen.brand,
    rentalStatus: chosen.status,
  };
  const facets = await carListFacets(db);
  const list = await listCars(db, filter, Number(word("page")) || 1);
  const narrowed = FILTERS.some((key) => chosen[key] !== "");

  /** This page's address with some of its words changed; an empty word is dropped. */
  const href = (change: Partial<Record<(typeof FILTERS)[number] | "page", string>>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...chosen, page: "", ...change })) if (value) next.set(key, value);
    const text = next.toString();
    return text ? `/cars?${text}` : "/cars";
  };
  const first = (list.page - 1) * CARS_PAGE_SIZE + 1;
  const last = first + list.cars.length - 1;

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-[18px]">
      <header className="flex flex-col gap-2 px-1 sm:px-2">
        <Link href="/" className="flex min-h-11 w-fit items-center gap-1.5 text-[15px] font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-[18px]" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="flex flex-wrap items-baseline gap-x-3 text-[28px] leading-[1.15] font-medium tracking-[-0.025em]">
          {t("title")}
          <span className="text-base font-normal tracking-normal text-muted-foreground tabular-nums">
            {t("total", { count: facets.total })}
          </span>
        </h1>
      </header>

      {/* Rental status, the way the owner's list counts the fleet: each a way to narrow. */}
      {facets.rentalStatuses.length > 0 && (
        <nav aria-label={t("rentalStatus")} className="flex flex-wrap gap-2 px-1 sm:px-2">
          {[{ status: "", count: facets.total }, ...facets.rentalStatuses].map(({ status, count }) => {
            const on = chosen.status === status;
            return (
              <Link
                key={status || "all"}
                href={href({ status })}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full px-4 text-[15px] font-medium shadow-card",
                  on ? "bg-foreground text-background" : "bg-card hover:bg-muted",
                )}
              >
                {status || t("all")}
                <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground")}>
                  {count.toLocaleString("en-US")}
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      <Form
        action="/cars"
        className="grid grid-cols-1 items-end gap-3 rounded-card bg-card p-4 shadow-card sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto]"
      >
        {chosen.status && <input type="hidden" name="status" value={chosen.status} />}
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("searchLabel")}
          <span className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-faint" aria-hidden />
            <input type="search" name="search" defaultValue={chosen.search} placeholder={t("searchPlaceholder")} className={cn(FIELD, "pl-10")} />
          </span>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("cooperative")}
          <select name="cooperative" defaultValue={chosen.cooperative} className={FIELD}>
            <option value="">{t("all")}</option>
            {facets.cooperatives.map((cooperative) => (
              <option key={cooperative.id} value={cooperative.id}>
                {cooperative.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("portfolio")}
          <select name="portfolio" defaultValue={chosen.portfolio} className={FIELD}>
            <option value="">{t("all")}</option>
            {facets.portfolios.map((portfolio) => (
              <option key={portfolio} value={portfolio}>
                {portfolio}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
          {t("brand")}
          <select name="brand" defaultValue={chosen.brand} className={FIELD}>
            <option value="">{t("all")}</option>
            {facets.brands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="h-11 rounded-[12px] fill-primary px-6 text-[15px] font-medium outline-none hover:brightness-105 focus-visible:ring-3 focus-visible:ring-ring/50 sm:col-span-2 lg:col-span-1"
        >
          {t("show")}
        </button>
      </Form>

      <section className="rounded-card bg-card p-2 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pt-2 pb-1 sm:px-4">
          <p className="font-medium tabular-nums">{narrowed ? t("found", { count: list.total }) : t("total", { count: list.total })}</p>
          {narrowed && (
            <Link href="/cars" className="flex min-h-11 items-center text-[15px] font-medium text-primary hover:underline">
              {t("clear")}
            </Link>
          )}
        </div>

        {list.cars.length === 0 ? (
          <p className="px-3 pt-1 pb-4 text-muted-foreground sm:px-4">{t("empty")}</p>
        ) : (
          <>
            <div className="hidden grid-cols-[136px_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_16px] gap-x-4 px-3 py-2 text-[13.5px] text-muted-foreground sm:px-4 lg:grid">
              <span>{t("colCar")}</span>
              <span>{t("colRenter")}</span>
              <span>{t("colCooperative")}</span>
              <span>{t("colRentalStatus")}</span>
            </div>
            <ul className="divide-y">
              {list.cars.map((car) => (
                <li key={car.id}>
                  <Link
                    href={carHref(car.id, "cars")}
                    className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-3 hover:bg-muted sm:px-4 lg:grid-cols-[136px_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_16px]"
                  >
                    <span>
                      <PlateChip plate={car.plate} brand={car.brand} />
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block truncate", car.renter ? "font-medium" : "text-muted-foreground")}>
                        {car.renter ? car.renter.name : t("noRenter")}
                      </span>
                      {car.renter?.phone && (
                        <span className="block text-[13.5px] text-muted-foreground tabular-nums">{formatPhone(car.renter.phone)}</span>
                      )}
                    </span>
                    <span className="min-w-0 max-lg:col-span-2">
                      <span className="block truncate">{car.cooperative.name}</span>
                      <span className="block truncate text-[13.5px] text-muted-foreground">
                        {[car.portfolio, carLine(car)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className={cn("min-w-0 truncate max-lg:col-span-2 max-lg:text-[13.5px]", car.rentalStatus ? "" : "text-muted-foreground")}>
                      {car.rentalStatus ?? t("noStatus")}
                    </span>
                    <ArrowRight className="hidden size-4 text-faint lg:block" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>

            <nav aria-label={t("pagesLabel")} className="flex flex-wrap items-center justify-between gap-3 px-3 pt-3 pb-2 sm:px-4">
              <p className="text-sm text-muted-foreground tabular-nums">{t("range", { from: first, to: last, total: list.total })}</p>
              <span className="flex gap-2">
                {list.page > 1 && (
                  <Link href={href({ page: String(list.page - 1) })} className="flex h-11 items-center gap-1.5 rounded-full bg-muted px-4 text-[15px] font-medium hover:bg-ground">
                    <ArrowLeft className="size-4" aria-hidden />
                    {t("previous")}
                  </Link>
                )}
                {list.page < list.pages && (
                  <Link href={href({ page: String(list.page + 1) })} className="flex h-11 items-center gap-1.5 rounded-full bg-muted px-4 text-[15px] font-medium hover:bg-ground">
                    {t("next")}
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </span>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}
