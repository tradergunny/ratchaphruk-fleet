import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatTime,
  formatWeekday,
  formatDayMonth,
  formatDayShort,
  formatMonthYear,
  formatWeekdayShort,
  addDaysInput,
  parseDateInput,
  toDateInput,
  todayInput,
} from "@/lib/dates";

// 20 November 2026 (a Friday), 09:30 in Bangkok.
const morning = new Date("2026-11-20T02:30:00Z");

describe("formatDate", () => {
  it("writes the year in the Buddhist era, in Thai", () => {
    expect(formatDate(morning, "th")).toBe("20 พฤศจิกายน 2569");
    expect(formatDate(morning, "th", "short")).toBe("20 พ.ย. 2569");
  });

  it("keeps the Buddhist-era year in English and says so", () => {
    expect(formatDate(morning, "en")).toBe("20 November 2569 BE");
    expect(formatDate(morning, "en", "short")).toBe("20 Nov 2569 BE");
  });

  it("uses Bangkok's day, not the server's", () => {
    // 18:30 UTC on the 19th is already 01:30 on the 20th in Bangkok.
    expect(formatDate(new Date("2026-11-19T18:30:00Z"), "th")).toBe("20 พฤศจิกายน 2569");
    // 16:59 UTC on New Year's Eve is 23:59 in Bangkok: still the old year.
    expect(formatDate(new Date("2026-12-31T16:59:00Z"), "th")).toBe("31 ธันวาคม 2569");
    expect(formatDate(new Date("2026-12-31T17:00:00Z"), "th")).toBe("1 มกราคม 2570");
  });

  it("uses Western digits, as the workshop's own paperwork does", () => {
    expect(formatDate(morning, "th")).not.toMatch(/[๐-๙]/);
  });
});

describe("formatTime", () => {
  it("is a 24-hour Bangkok clock", () => {
    expect(formatTime(morning)).toBe("09:30");
    expect(formatTime(new Date("2026-11-20T17:05:00Z"))).toBe("00:05");
    expect(formatTime(new Date("2026-11-20T07:05:00Z"))).toBe("14:05");
  });
});

describe("formatWeekday", () => {
  it("names the Bangkok weekday in either language", () => {
    expect(formatWeekday(morning, "th")).toBe("วันศุกร์");
    expect(formatWeekday(morning, "en")).toBe("Friday");
  });
});

describe("calendar dates (a Contract Holder's period)", () => {
  it("today is Bangkok's day, not the server's", () => {
    expect(todayInput(new Date("2026-11-19T18:30:00Z"))).toBe("2026-11-20");
    expect(todayInput(new Date("2026-11-20T16:59:00Z"))).toBe("2026-11-20");
  });

  it("a date input round-trips through a stored DATE", () => {
    const date = parseDateInput("2026-02-28");
    expect(date?.toISOString()).toBe("2026-02-28T00:00:00.000Z");
    expect(toDateInput(date!)).toBe("2026-02-28");
    // Shown in Bangkok it is still that day.
    expect(formatDate(date!, "th")).toBe("28 กุมภาพันธ์ 2569");
  });

  it("refuses what is not a real date", () => {
    for (const bad of ["", "2026-02-30", "2026-2-1", "28/02/2026", "2026-13-01"]) {
      expect(parseDateInput(bad), bad).toBeNull();
    }
  });
});

describe("short day labels and day arithmetic (issue 29)", () => {
  // 7 December 2026 is a Monday; midnight UTC is 07:00 in Bangkok, the same day.
  const monday = new Date("2026-12-07T00:00:00.000Z");

  it("day and month without the year, in Bangkok time", () => {
    expect(formatDayMonth(monday, "th")).toBe("7 ธ.ค.");
    expect(formatDayMonth(monday, "en")).toBe("7 Dec");
  });

  it("short weekday and day", () => {
    expect(formatDayShort(monday, "th")).toBe("จ. 7");
    expect(formatDayShort(monday, "en")).toBe("Mon 7");
  });

  it("short weekday alone, and month with the Buddhist-era year", () => {
    expect(formatWeekdayShort(monday, "th")).toBe("จ.");
    expect(formatWeekdayShort(monday, "en")).toBe("Mon");
    expect(formatMonthYear(monday, "th")).toBe("ธันวาคม 2569");
    expect(formatMonthYear(monday, "en")).toBe("December 2569 BE");
  });

  it("short names do not depend on the runtime's ICU data", () => {
    // The week of Monday 7 December 2026, each day at 07:00 in Bangkok.
    const week = (locale: "th" | "en") =>
      [0, 1, 2, 3, 4, 5, 6].map((i) =>
        formatWeekdayShort(new Date(Date.UTC(2026, 11, 7 + i)), locale),
      );
    expect(week("th")).toEqual(["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."]);
    expect(week("en")).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);

    const months = (locale: "th" | "en") =>
      Array.from({ length: 12 }, (_, m) =>
        formatDayMonth(new Date(Date.UTC(2026, m, 15)), locale).split(" ")[1],
      );
    expect(months("th")).toEqual([
      "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
      "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
    ]);
    expect(months("en")).toEqual([
      "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ]);
    expect(formatDate(new Date("2026-09-15T02:30:00Z"), "en", "short")).toBe("15 Sep 2569 BE");
  });

  it("the short weekday and month are Bangkok's, not the server's", () => {
    // 18:30 UTC on Monday 30 November is 01:30 on Tuesday 1 December in Bangkok.
    const lateMonday = new Date("2026-11-30T18:30:00Z");
    expect(formatDayShort(lateMonday, "th")).toBe("อ. 1");
    expect(formatDayMonth(lateMonday, "th")).toBe("1 ธ.ค.");
    expect(formatDate(lateMonday, "en", "short")).toBe("1 Dec 2569 BE");
  });

  it("adds calendar days across a month and a year", () => {
    expect(addDaysInput("2026-12-07", 2)).toBe("2026-12-09");
    expect(addDaysInput("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysInput("2026-12-07", -7)).toBe("2026-11-30");
  });
});
