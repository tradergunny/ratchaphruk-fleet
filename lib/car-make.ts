/**
 * The maker of a car, as the owner's list writes it, and the mark it shows
 * (M9 decision 46). Server and client components both read this.
 */

/** The makers we hold a mark for (components/blocks/car-mark.tsx). */
export type CarMake = "toyota" | "mg";

const MAKES: Record<string, CarMake> = { toyota: "toyota", mg: "mg" };

/** The mark for a brand as written ("TOYOTA", " mg "), or null: no mark is drawn. */
export function carMake(brand: string | null | undefined): CarMake | null {
  return MAKES[(brand ?? "").trim().toLowerCase()] ?? null;
}

/** The model and fuel in words, as the list writes them: "ALTIS 1.6G AUTO · NGV". Null when it says neither. */
export function carLine(car: { model?: string | null; fuel?: string | null }): string | null {
  const parts = [car.model, car.fuel].map((part) => part?.trim()).filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
