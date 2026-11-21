import { CarFront, ClipboardList, Wrench } from "lucide-react";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { isLocale } from "@/i18n/config";
import { formatDate, formatWeekday } from "@/lib/dates";
import { can, homePath } from "@/lib/permissions";
import { requireSession, tenantDb } from "@/lib/session";

// The signed-in home. Still empty on purpose: cars, Visits and Parts
// Requisitions arrive with their own issues. What it says depends on who is
// looking: the counter (Manager, Clerk) or the repair area (Mechanic,
// Storekeeper). Sales has no home here and goes to Appointments.
export default async function HomePage() {
  const session = await requireSession();
  if (homePath(session.role) !== "/") redirect(homePath(session.role));

  const db = await tenantDb();
  const [workshop, branch, t, rawLocale] = await Promise.all([
    db.workshop.findUniqueOrThrow({
      where: { id: session.workshopId },
      select: { name: true },
    }),
    session.branchId
      ? db.branch.findUnique({ where: { id: session.branchId }, select: { name: true } })
      : null,
    getTranslations("home"),
    getLocale(),
  ]);
  const locale = isLocale(rawLocale) ? rawLocale : "th";
  const today = new Date();

  const empty = can(session.role, "counter.view")
    ? { icon: CarFront, title: t("emptyTitle"), body: t("emptyBody") }
    : session.role === "STOREKEEPER"
      ? { icon: ClipboardList, title: t("storekeeperEmptyTitle"), body: t("storekeeperEmptyBody") }
      : { icon: Wrench, title: t("mechanicEmptyTitle"), body: t("mechanicEmptyBody") };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <section className="rounded-card bg-card px-6 py-5 shadow-card sm:px-8 sm:py-7">
        <p className="text-sm text-muted-foreground">
          {formatWeekday(today, locale)} · {formatDate(today, locale)}
        </p>
        <h1 className="mt-1 text-[32px] leading-[1.2] font-medium tracking-[-0.02em]">
          {t("greeting", { name: session.name })}
        </h1>
        <p className="mt-1 text-muted-foreground">
          {workshop.name} · {branch?.name ?? t("allBranches")}
        </p>
      </section>

      <EmptyState {...empty} />
    </div>
  );
}
