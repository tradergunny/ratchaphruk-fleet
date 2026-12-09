/**
 * How a counted part's shelf reads on screen: the words and the warning
 * colour beside what is left. Display only: what is left is still worked out
 * in lib/stock.ts, and nothing here is stored or sent anywhere.
 *
 * A plain module: the stock screen and the Parts List both read it, from
 * server and client components.
 */

/**
 * At this many pieces or fewer a shelf reads "low". One number for every
 * part, chosen for the screen (one car's set of tyres, the only parts
 * counted so far). A level per part would be a column on Part.
 */
export const LOW_STOCK_AT = 4;

export type StockLevel = "notStarted" | "below" | "out" | "low" | "ok";

export function stockLevel(stock: { left: number; started: boolean } | undefined): StockLevel {
  if (!stock?.started) return "notStarted";
  if (stock.left < 0) return "below";
  if (stock.left === 0) return "out";
  return stock.left <= LOW_STOCK_AT ? "low" : "ok";
}

/** Below zero, empty or low: said in the warning colour. */
export function needsAttention(level: StockLevel): level is "below" | "out" | "low" {
  return level === "below" || level === "out" || level === "low";
}
