import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/blocks/action-form";
import { LineBadge } from "@/components/blocks/line-badge";
import { PlateChip } from "@/components/blocks/plate-chip";
import { isLocale } from "@/i18n/config";
import { formatDate } from "@/lib/dates";
import { linkablePeople } from "@/lib/line-link";
import { homePath } from "@/lib/permissions";
import { tenantContext } from "@/lib/session";
import { unlinkLineAction } from "./actions";
import { MakeLink } from "./make-link";

// A car's LINE page (issue 28): its Contract Holder and regular Drivers, whose
// LINE is linked, a one-time link for each, and unlinking. For Sales and the
// counter.
export default async function CarLinePage({ params }: PageProps<"/cars/[id]/line">) {
  const { session, db } = await tenantContext("line.link");
  const { id } = await params;
  const car = await linkablePeople(db, id);
  if (!car) notFound();

  const [t, rawLocale] = await Promise.all([getTranslations("lineLink"), getLocale()]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const back = `${homePath(session.role)}?plate=${encodeURIComponent(car.plate)}`;
  const officialAccount = Boolean(process.env.LINE_OA_BASIC_ID?.trim());

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-[18px]">
      <section className="flex flex-col gap-3 rounded-card bg-card px-5 py-6 shadow-card sm:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={back}
            aria-label={t("back")}
            className="grid size-12 flex-none place-items-center rounded-full bg-muted hover:bg-ground"
          >
            <ArrowLeft className="size-6" aria-hidden />
          </Link>
          <PlateChip plate={car.plate} size="xl" />
          {car.province && <span className="text-muted-foreground">{car.province}</span>}
        </div>
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
        <p className="text-muted-foreground">{t("hint")}</p>
        {!officialAccount && (
          <p role="status" className="rounded-[14px] bg-warn/10 px-4 py-2.5 text-sm font-medium text-warn">
            {t("noOfficialAccount")}
          </p>
        )}
      </section>

      {car.people.length === 0 ? (
        <p className="rounded-card bg-card px-6 py-5 text-muted-foreground shadow-card">{t("noPeople")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {car.people.map((person) => (
            <li key={person.id} className="flex flex-col gap-3 rounded-card bg-card px-5 py-5 shadow-card sm:px-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-lg font-semibold">{person.name}</span>
                <span className="text-sm text-muted-foreground">{person.isHolder ? t("holder") : t("regular")}</span>
                {person.link && <LineBadge />}
              </div>
              {person.link ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="flex-1 text-sm text-muted-foreground">
                    {t("connectedSince", { date: formatDate(person.link.linkedAt, locale) })}
                  </p>
                  <ActionForm action={unlinkLineAction} submitLabel={t("unlink")} variant="outline">
                    <input type="hidden" name="linkId" value={person.link.id} />
                  </ActionForm>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t("notConnected")}</p>
              )}
              <MakeLink carId={car.id} driverId={person.id} name={person.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
