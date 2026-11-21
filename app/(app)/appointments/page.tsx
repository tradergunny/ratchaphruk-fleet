import { CalendarDays } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/blocks/empty-state";
import { requirePermission } from "@/lib/session";

// Appointments are release 3. The page exists now because it is the one
// thing Sales may open (decision 29), so Sales has somewhere to land.
export default async function AppointmentsPage() {
  await requirePermission("appointments.view");
  const t = await getTranslations("appointments");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-[18px]">
      <h1 className="px-2 text-[28px] font-medium tracking-[-0.02em]">{t("title")}</h1>
      <EmptyState icon={CalendarDays} title={t("emptyTitle")} body={t("emptyBody")} />
    </div>
  );
}
