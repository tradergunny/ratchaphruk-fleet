import { CarFront } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/config";
import { formatDate, formatWeekday } from "@/lib/dates";
import { requireSession, tenantDb } from "@/lib/session";

// The signed-in home. Empty on purpose: cars, Visits and the plate box arrive
// with their own issues. It shows which Workshop this is and today's date the
// way the workshop writes it.
export default async function HomePage() {
  const session = await requireSession();
  const db = await tenantDb();
  const [workshop, t, rawLocale] = await Promise.all([
    db.workshop.findUniqueOrThrow({
      where: { id: session.workshopId },
      select: { name: true },
    }),
    getTranslations("home"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const today = new Date();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <section className="rounded-card bg-card px-6 py-5 shadow-card sm:px-8 sm:py-7">
        <p className="text-sm text-muted-foreground">
          {formatWeekday(today, locale)} · {formatDate(today, locale)}
        </p>
        <h1 className="mt-1 text-[32px] leading-[1.2] font-medium tracking-[-0.02em]">
          {t("greeting", { name: session.name })}
        </h1>
        <p className="mt-1 text-muted-foreground">{workshop.name}</p>
      </section>

      <section className="flex flex-1 flex-col items-center justify-center rounded-card bg-card px-6 py-14 text-center shadow-card">
        <span
          aria-hidden
          className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"
        >
          <CarFront className="size-7" strokeWidth={1.5} />
        </span>
        <h2 className="mt-4 text-lg font-semibold">{t("emptyTitle")}</h2>
        <p className="mt-1 max-w-[36ch] text-muted-foreground text-pretty">{t("emptyBody")}</p>
      </section>
    </div>
  );
}
