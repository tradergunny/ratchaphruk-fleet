import { describe, expect, it } from "vitest";
import { dayBars, MAX_DAY_BARS, monthBars, peak, periodOf, periodRange, split } from "@/app/(app)/reports/figures";

/**
 * How the reports page arranges the figures lib/reports.ts works out: the
 * usual periods and the bars of its small chart. No database, made-up amounts.
 */
describe("the usual periods", () => {
  it("counts each from today, in whole Bangkok days", () => {
    expect(periodRange("today", "2026-12-09")).toEqual({ from: "2026-12-09", to: "2026-12-09" });
    expect(periodRange("last7", "2026-12-03")).toEqual({ from: "2026-11-27", to: "2026-12-03" });
    expect(periodRange("thisMonth", "2026-12-09")).toEqual({ from: "2026-12-01", to: "2026-12-09" });
    expect(periodRange("lastMonth", "2026-12-09")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodRange("lastMonth", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("lastMonth", "2028-03-31")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("names the period the days on the screen are, or none", () => {
    expect(periodOf("2026-12-01", "2026-12-09", "2026-12-09")).toBe("thisMonth");
    expect(periodOf("2026-12-03", "2026-12-09", "2026-12-09")).toBe("last7");
    expect(periodOf("2026-12-02", "2026-12-09", "2026-12-09")).toBeUndefined();
    // On the first of a month, today and this month are the same day: the first listed wins.
    expect(periodOf("2026-12-01", "2026-12-01", "2026-12-01")).toBe("today");
  });
});

describe("the bars", () => {
  const days = [
    { day: "2026-12-09", revenueSatang: 295_000 },
    { day: "2026-12-07", revenueSatang: 590_000 },
  ];

  it("draws every day of the range, the days that closed nothing as empty bars", () => {
    const bars = dayBars(days, "2026-12-06", "2026-12-09", "2026-12-09")!;
    expect(bars.map((bar) => bar.key)).toEqual(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(bars.map((bar) => bar.satang)).toEqual([0, 590_000, 0, 295_000]);
    expect(bars.map((bar) => bar.share)).toEqual([0, 1, 0, 0.5]);
    expect(bars.map((bar) => bar.now)).toEqual([false, false, false, true]);
    expect(peak(bars).key).toBe("2026-12-07");
  });

  it("draws no chart for one day, for too many days, or when nothing was charged", () => {
    expect(dayBars(days, "2026-12-09", "2026-12-09", "2026-12-09")).toBeNull();
    expect(dayBars(days, "2026-01-01", "2026-12-09", "2026-12-09")).toBeNull();
    expect(dayBars([], "2026-12-01", "2026-12-09", "2026-12-09")).toBeNull();
    expect(dayBars([{ day: "2026-12-07", revenueSatang: 0 }], "2026-12-01", "2026-12-09", "2026-12-09")).toBeNull();
    expect(dayBars(days, "2026-10-09", "2026-12-09", "2026-12-09")).toHaveLength(MAX_DAY_BARS);
  });

  it("draws every month the range touches, across a new year", () => {
    const months = [{ month: "2027-01", revenueSatang: 100 }, { month: "2026-11", revenueSatang: 400 }];
    const bars = monthBars(months, "2026-11-20", "2027-01-05", "2027-01-05")!;
    expect(bars.map((bar) => bar.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(bars.map((bar) => bar.share)).toEqual([1, 0, 0.25]);
    expect(bars.map((bar) => bar.now)).toEqual([false, false, true]);
    expect(monthBars(months, "2027-01-01", "2027-01-05", "2027-01-05")).toBeNull();
  });
});

describe("the Payer split", () => {
  it("is two whole percents that add up to 100", () => {
    expect(split(3_655_000, 1_357_100)).toEqual([73, 27]);
    expect(split(1, 2)).toEqual([33, 67]);
    expect(split(500, 0)).toEqual([100, 0]);
  });

  it("is nothing when nothing was charged", () => {
    expect(split(0, 0)).toBeNull();
  });
});
