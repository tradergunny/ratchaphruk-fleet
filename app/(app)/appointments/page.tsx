import { CalendarDays, MessageCircle } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { findCars, SEARCH_LIMIT } from "@/lib/cars";
import { normalizePlate } from "@/lib/normalize";
import { can } from "@/lib/permissions";
import { requirePermission, tenantDb } from "@/lib/session";
import { PlateSearch } from "../plate-search";

// Appointments are release 3. The page exists now because it is the one
// thing Sales may open (decision 29), so Sales has somewhere to land. Sales
// finds a car here to link its people's LINE (issue 28); the counter does
// the same from its own plate search.
export default async function AppointmentsPage({ searchParams }: PageProps<"/appointments">) {
  const session = await requirePermission("appointments.view");
  const [t, tLine, tCars] = await Promise.all([
    getTranslations("appointments"),
    getTranslations("lineLink"),
    getTranslations("cars"),
  ]);
  const params = await searchParams;
  const typed = typeof params.plate === "string" ? params.plate : "";
  const plate = normalizePlate(typed);
  const canLink = can(session.role, "line.link");
  const cars = canLink && plate ? await findCars(await tenantDb(), plate) : [];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <h1 className="px-2 text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
      <EmptyState icon={CalendarDays} title={t("emptyTitle")} body={t("emptyBody")} />

      {canLink && (
        <section className="flex flex-col gap-3 rounded-card bg-card p-4 shadow-card">
          <div className="px-2">
            <h2 className="text-lg font-semibold">{tLine("findTitle")}</h2>
            <p className="text-sm text-muted-foreground">{tLine("findHint")}</p>
          </div>
          <PlateSearch initial={typed} path="/appointments" />
          {plate && (
            <p className="px-2 text-sm text-muted-foreground" role="status">
              {cars.length >= SEARCH_LIMIT ? tCars("tooMany", { count: SEARCH_LIMIT }) : tCars("resultCount", { count: cars.length })}
            </p>
          )}
          {cars.length > 0 && (
            <ul className="divide-y">
              {cars.map((car) => {
                const people = [
                  ...(car.contract ? [car.contract.driver] : []),
                  ...car.regularDrivers.map((regular) => regular.driver),
                ];
                return (
                  <li key={car.id}>
                    <Link
                      href={`/cars/${car.id}/line`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[16px] px-3 py-3 hover:bg-muted"
                    >
                      <PlateChip plate={car.plate} />
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        {people.length === 0 ? (
                          <span className="text-muted-foreground">{tCars("noContractHolder")}</span>
                        ) : (
                          people.map((person) => (
                            <span key={person.id} className="flex items-center gap-1.5">
                              <span className="font-medium">{person.name}</span>
                              {car.lineLinked.includes(person.id) && <LineBadge />}
                            </span>
                          ))
                        )}
                      </span>
                      <span className="flex items-center gap-1 text-sm font-medium text-primary">
                        <MessageCircle className="size-4" aria-hidden />
                        {tLine("link")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
