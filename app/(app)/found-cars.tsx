import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PlateChip } from "@/components/blocks/plate-chip";
import type { Locale } from "@/i18n/config";
import {
  findCars,
  listCooperatives,
  listDrivers,
  SEARCH_LIMIT,
} from "@/lib/cars";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { tenantDb, type AppSession } from "@/lib/session";
import { openVisitsOfCars } from "@/lib/visits";
import { AddCarForm } from "./add-car-form";
import { CarCard } from "./car-card";

/**
 * The cars a typed plate finds, each a Slim Search Row (CONTEXT.md), or the
 * form to add it when none is found. The counter and the Manager's home both
 * show it in place of their lists while a plate is typed.
 */
export async function FoundCars({
  session,
  typed,
  locale,
}: {
  session: AppSession;
  typed: string;
  locale: Locale;
}) {
  const db = await tenantDb();
  const t = await getTranslations("cars");
  const plate = normalizePlate(typed);
  const canManage = can(session.role, "car.manage");

  // One after another: the local dev database mixes up simultaneous queries.
  const cars = await findCars(db, plate);
  const exact = cars.some((car) => car.plate === plate);
  const cooperatives = canManage && !exact ? await listCooperatives(db) : [];
  const drivers = cars.length > 0 && canManage ? await listDrivers(db) : [];
  // Whether each car is in a workshop now, at any Branch: see lib/visits.ts.
  const inWorkshop = await openVisitsOfCars(
    session.workshopId,
    cars.map((car) => car.id),
  );

  return (
    <>
      {cars.length > 0 && (
        <p className="px-2 text-sm text-muted-foreground" role="status">
          {cars.length >= SEARCH_LIMIT
            ? t("tooMany", { count: SEARCH_LIMIT })
            : t("resultCount", { count: cars.length })}
        </p>
      )}
      {cars.map((car) => (
        <CarCard
          key={car.id}
          car={car}
          drivers={drivers}
          locale={locale}
          canManage={canManage}
          canOpen={can(session.role, "visit.open")}
          canLink={can(session.role, "line.link")}
          openVisit={inWorkshop.get(car.id) ?? null}
          // Its page is in reach only at the Visit's own Branch (lib/access.ts).
          visitInReach={
            !session.branchId ||
            inWorkshop.get(car.id)?.branchId === session.branchId
          }
          searched={typed.trim()}
        />
      ))}
      {cars.length === 0 ? (
        <section className="flex flex-col gap-4 rounded-card bg-card px-5 py-5 shadow-card sm:px-6">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {t("notFoundTitle")}
              <PlateChip plate={plate} />
            </h2>
            {canManage && (
              <p className="mt-1 text-muted-foreground">{t("notFoundBody")}</p>
            )}
          </div>
          {canManage && (
            // Keyed by the plate: the form keeps typed values across searches otherwise.
            <AddCarForm key={plate} plate={plate} cooperatives={cooperatives} />
          )}
        </section>
      ) : (
        // A car was found, so adding another is one quiet line: the
        // form is rarely the next step, and opens when asked for.
        !exact &&
        canManage && (
          <details className="group/add px-2 open:rounded-card open:bg-card open:px-5 open:py-5 open:shadow-card sm:open:px-6">
            <summary className="flex min-h-11 w-fit cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground marker:hidden [&::-webkit-details-marker]:hidden">
              {t("notThisCar")}
              <span className="flex items-center gap-2 font-medium text-primary group-hover/add:underline">
                <Plus className="size-4" aria-hidden />
                {t.rich("addAsNew", {
                  plate: () => <PlateChip plate={plate} />,
                })}
              </span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <p className="text-muted-foreground">{t("notFoundBody")}</p>
              <AddCarForm
                key={plate}
                plate={plate}
                cooperatives={cooperatives}
              />
            </div>
          </details>
        )
      )}
    </>
  );
}
