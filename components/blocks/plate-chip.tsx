import { splitPlate } from "@/lib/normalize";
import { cn } from "@/lib/utils";

/**
 * A plate as it is painted on a taxi, after the mockup: yellow, letters
 * small, number large. Takes the stored (normalized) plate.
 */
export function PlateChip({ plate, size = "md" }: { plate: string; size?: "md" | "xl" }) {
  const { prefix, number } = splitPlate(plate);
  return (
    <span
      className={cn(
        "inline-flex flex-none items-baseline border-[#1b1700] bg-[#fcd535] whitespace-nowrap text-[#1b1700]",
        size === "xl"
          ? "gap-2 rounded-[11px] border-2 px-4 pt-[3px] pb-0.5 leading-[1.3]"
          : "gap-1.5 rounded-[7px] border-[1.5px] px-2 py-px leading-[1.3]",
      )}
    >
      {prefix && <span className={size === "xl" ? "text-xl font-medium" : "text-xs font-medium"}>{prefix}</span>}
      <span
        className={cn(
          "font-semibold",
          size === "xl" ? "text-[30px] tracking-[0.02em]" : "text-[17px] tracking-[0.03em]",
        )}
      >
        {number}
      </span>
    </span>
  );
}
