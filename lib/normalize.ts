/**
 * Plate and phone normalization, copied from AutomotiveOA (decision 39).
 *
 * A plate is the way in to a car (PRODUCT.md), and it is unique in one
 * Workshop ignoring province, so plates are stored and matched with spacing
 * stripped. Normalize on EVERY write and lookup so the unique constraint and
 * plate search behave the same way every time.
 *
 * A phone is NOT an identity key in this product: the workshop's data may
 * lack phones and drivers share them. The phone helpers are here only to
 * store and show the ones we do have in one form.
 */

/**
 * Phone → digits only, +66 country code folded to the domestic leading 0
 * ("+66 81 234 5678" → "0812345678", "081-234-5678" → "0812345678").
 */
export function normalizePhone(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("66") && digits.length > 9) {
    return "0" + digits.slice(2);
  }
  return digits;
}

/** Thai numbers: 9 digits (landline) or 10 digits (mobile), leading 0. */
export function isValidPhone(normalized: string): boolean {
  return /^0\d{8,9}$/.test(normalized);
}

/** Display form: 10 digits → 081-234-5678, 9 digits → 02-123-4567. */
export function formatPhone(normalized: string): string {
  if (/^0\d{9}$/.test(normalized)) {
    return `${normalized.slice(0, 3)}-${normalized.slice(3, 6)}-${normalized.slice(6)}`;
  }
  if (/^0\d{8}$/.test(normalized)) {
    return `${normalized.slice(0, 2)}-${normalized.slice(2, 5)}-${normalized.slice(5)}`;
  }
  return normalized;
}

/**
 * Plate → spaces/dashes/dots stripped, Latin uppercased ("ทม 1178" → "ทม1178",
 * "1มก-5201" → "1มก5201"). Thai characters are unaffected by case mapping.
 */
export function normalizePlate(input: string): string {
  return input.replace(/[\s\-.]+/g, "").toUpperCase();
}

/**
 * A stored plate split for display, the way it is painted: the letters (and
 * any leading digit) apart from the final number ("ทก1234" → "ทก" + "1234",
 * "1กข5201" → "1กข" + "5201"). Anything else is shown whole, as the number.
 */
export function splitPlate(plate: string): { prefix: string; number: string } {
  const match = /^(.*?)(\d+)$/.exec(plate);
  if (!match || !match[1]) return { prefix: "", number: plate };
  return { prefix: match[1], number: match[2]! };
}
