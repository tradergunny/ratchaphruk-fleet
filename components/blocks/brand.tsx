import { Wrench } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/**
 * The product's mark and name. No name is chosen yet (PRODUCT.md): the name
 * shown is the mockup's placeholder, held in messages as common.appName, and
 * the mark is a plain icon until there is a real one.
 */
export async function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  const t = await getTranslations("common");
  const large = size === "lg";

  return (
    <span className={cn("flex items-center font-semibold whitespace-nowrap", large ? "gap-3.5 text-2xl" : "gap-2.5 text-lg")}>
      <span
        aria-hidden
        className={cn(
          "grid flex-none place-items-center rounded-full bg-card text-primary shadow-card",
          large ? "size-16" : "size-11",
        )}
      >
        <Wrench className={large ? "size-7" : "size-5"} strokeWidth={1.75} />
      </span>
      {t("appName")}
    </span>
  );
}
