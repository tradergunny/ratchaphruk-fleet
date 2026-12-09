import { addDaysInput } from "@/lib/dates";

/**
 * How the reports page lays out what lib/reports.ts already worked out: the
 * usual periods offered as one tap, and the bars of its small chart
 * (DESIGN.md, Small charts). Nothing here reads the database or adds a
 * figure; it only arranges the ones the report holds.
 */

export const PERIODS = ["today", "last7", "thisMonth", "lastMonth"] as const;
export type Period = (typeof PERIODS)[number];

/** The usual periods as Bangkok days, counted from `today` ("2026-12-09"). */
export function periodRange(period: Period, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 8)}01`;
  if (period === "today") return { from: today, to: today };
  if (period === "last7") return { from: addDaysInput(today, -6), to: today };
  if (period === "thisMonth") return { from: monthStart, to: today };
  const lastDay = addDaysInput(monthStart, -1);
  return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
}

/** Which of the usual periods these days are, if any. */
export function periodOf(from: string, to: string, today: string): Period | undefined {
  return PERIODS.find((period) => {
    const range = periodRange(period, today);
    return range.from === from && range.to === to;
  });
}

export type Bar = {
  /** A day "2026-12-09" or a month "2026-12". */
  key: string;
  satang: number;
  /** Its height against the highest bar, 0 to 1. */
  share: number;
  /** Today, or the month today is in. */
  now: boolean;
};

/** More days than this and a bar is too thin to read: the months say it better. */
export const MAX_DAY_BARS = 62;

/**
 * One bar per day from `from` to `to`, oldest first, the days that closed
 * nothing included as empty bars. Null where a chart would say less than the
 * numbers do: a single day, too many days, or nothing charged.
 */
export function dayBars(days: { day: string; revenueSatang: number }[], from: string, to: string, today: string): Bar[] | null {
  const charged = new Map(days.map((row) => [row.day, row.revenueSatang]));
  const keys: string[] = [];
  for (let day = from; day <= to && keys.length <= MAX_DAY_BARS; day = addDaysInput(day, 1)) keys.push(day);
  if (keys.length < 2 || keys.length > MAX_DAY_BARS) return null;
  return bars(keys, charged, today);
}

/** One bar per calendar month the range touches, oldest first. Null for a single month or nothing charged. */
export function monthBars(months: { month: string; revenueSatang: number }[], from: string, to: string, today: string): Bar[] | null {
  const charged = new Map(months.map((row) => [row.month, row.revenueSatang]));
  const keys: string[] = [];
  let [year, month] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const last = to.slice(0, 7);
  // A range is at most a year and a day (lib/office.ts), so at most 14 months.
  for (let guard = 0; guard < 24; guard += 1) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (key > last) break;
    keys.push(key);
    if (month === 12) [year, month] = [year + 1, 1];
    else month += 1;
  }
  if (keys.length < 2) return null;
  return bars(keys, charged, today.slice(0, 7));
}

function bars(keys: string[], charged: Map<string, number>, now: string): Bar[] | null {
  const highest = Math.max(0, ...keys.map((key) => charged.get(key) ?? 0));
  if (highest <= 0) return null;
  return keys.map((key) => {
    const satang = Math.max(0, charged.get(key) ?? 0);
    return { key, satang, share: satang / highest, now: key === now };
  });
}

/** The highest bar, the earliest one when two are level. */
export function peak(all: Bar[]): Bar {
  return all.reduce((best, bar) => (bar.satang > best.satang ? bar : best), all[0]);
}

/** Two shares of a whole as whole percents that add up to 100, or null when there is nothing to split. */
export function split(first: number, second: number): [number, number] | null {
  const whole = first + second;
  if (whole <= 0 || first < 0 || second < 0) return null;
  const share = Math.round((first / whole) * 100);
  return [share, 100 - share];
}
