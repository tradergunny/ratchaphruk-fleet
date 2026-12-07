/**
 * A signature drawn with a finger (decision 27), kept as SVG path data: one
 * "M x y" per stroke followed by "L x y" points, whole numbers inside a
 * SIGNATURE_WIDTH × SIGNATURE_HEIGHT box. Small to store, sharp at any
 * size, and drawn as-is on the screen and in the frozen copy (issue 19).
 *
 * Plain module: the drawing pad (client) and the server share it.
 */

export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;
/** Far more than any signature needs; a guard against junk. */
export const SIGNATURE_MAX_LENGTH = 40_000;
/** Fewer points than this is a tap, not a signature. */
export const SIGNATURE_MIN_POINTS = 8;

type Point = readonly [number, number];

/** Strokes as the pad records them → path data. */
export function strokesToPath(strokes: readonly (readonly Point[])[]): string {
  return strokes
    .filter((stroke) => stroke.length > 0)
    .map((stroke) =>
      stroke
        .map(([x, y], index) => `${index === 0 ? "M" : "L"}${clampX(x)} ${clampY(y)}`)
        .join(""),
    )
    .join("");
}

const clampX = (x: number) => Math.min(SIGNATURE_WIDTH, Math.max(0, Math.round(x)));
const clampY = (y: number) => Math.min(SIGNATURE_HEIGHT, Math.max(0, Math.round(y)));

const PATH = /^(?:M\d{1,3} \d{1,3}(?:L\d{1,3} \d{1,3})*)+$/;
const POINT = /[ML](\d{1,3}) (\d{1,3})/g;

/**
 * The signature if it is one, else null: well-formed path data, inside the
 * box, not too long, and enough ink to be more than a tap.
 */
export function cleanSignature(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > SIGNATURE_MAX_LENGTH || !PATH.test(raw)) return null;
  let points = 0;
  for (const [, x, y] of raw.matchAll(POINT)) {
    if (Number(x) > SIGNATURE_WIDTH || Number(y) > SIGNATURE_HEIGHT) return null;
    points += 1;
  }
  return points >= SIGNATURE_MIN_POINTS ? raw : null;
}
