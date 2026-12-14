import { CarMark } from "@/components/blocks/car-mark";
import { carMake } from "@/lib/car-make";
import { splitPlate } from "@/lib/normalize";
import { cn } from "@/lib/utils";

/**
 * A plate drawn like the one on the taxi (DESIGN.md, Plate chip): yellow,
 * a pressed double rim, letters and digits the same height. The large one
 * may carry the province under the number, as a real plate does. Takes the
 * stored (normalized) plate.
 *
 * Given the car's brand, the maker's mark stands at the plate's left, beside
 * it and never on it (M9 decision 46). A brand with no mark changes nothing.
 */
export function PlateChip({
  plate,
  size = "md",
  province,
  brand,
}: {
  plate: string;
  size?: "md" | "xl";
  /** Written under the number, on the large plate only. */
  province?: string | null;
  /** The car's maker as the owner's list writes it. */
  brand?: string | null;
}) {
  const { prefix, number } = splitPlate(plate);
  const xl = size === "xl";
  const chip = (
    <span
      className={cn(
        "inline-flex flex-none flex-col items-center bg-[#fcd535] font-semibold whitespace-nowrap text-[#1b1700]",
        xl
          ? "rounded-[8px] px-5 pt-1.5 pb-[5px] text-[28px] leading-[1.15] tracking-[0.02em] shadow-[inset_0_0_0_1.5px_#1b1700,inset_0_0_0_4px_#fcd535,inset_0_0_0_5px_rgba(27,23,0,0.35)]"
          : "rounded-[5px] px-[9px] py-0.5 text-[15px] leading-[1.3] tracking-[0.02em] shadow-[inset_0_0_0_1px_#1b1700,inset_0_0_0_2.5px_#fcd535,inset_0_0_0_3px_rgba(27,23,0,0.35)]",
      )}
    >
      <span>{prefix ? `${prefix} ${number}` : number}</span>
      {xl && province && <span className="mt-px text-[11px] leading-[1.3] font-medium tracking-normal">{province}</span>}
    </span>
  );
  if (!carMake(brand)) return chip;
  return (
    <span className={cn("inline-flex flex-none items-center", xl ? "gap-3" : "gap-2")}>
      <CarMark brand={brand} className={xl ? "size-7" : "size-5"} />
      {chip}
    </span>
  );
}
