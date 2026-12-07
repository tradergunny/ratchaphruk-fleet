import { MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";

/** A person whose LINE is linked to this car (issue 28). */
export async function LineBadge() {
  const t = await getTranslations("lineLink");
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ok/10 px-2 py-0.5 text-xs font-medium text-ok">
      <MessageCircle className="size-3.5" aria-hidden />
      {t("connected")}
    </span>
  );
}
