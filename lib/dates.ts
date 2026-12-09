/**
 * Dates as the workshop reads them: Buddhist-era years, Bangkok time.
 *
 * Every date shown or printed goes through here, in both UI languages, so a
 * year is never shown as 2026 in one place and 2569 in another. The server
 * may run in UTC (Vercel does), so the time zone is always stated.
 */

export const WORKSHOP_TIME_ZONE = "Asia/Bangkok";

export type DateLocale = "th" | "en";

const INTL_LOCALE: Record<DateLocale, string> = {
  th: "th-TH-u-ca-buddhist-nu-latn",
  en: "en-GB-u-ca-buddhist",
};

type DateStyle = "long" | "short";

/**
 * Short weekday and month names are fixed here, not asked of `Intl`: a
 * runtime's ICU data changes how it abbreviates them (Thai "จ." became
 * "จันทร์", English "Sep" became "Sept"), and a label must not depend on the
 * server's Node version. Weekdays start on Sunday, as `getUTCDay()` counts.
 */
const WEEKDAYS_SHORT: Record<DateLocale, readonly string[]> = {
  th: ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
};

const MONTHS_SHORT: Record<DateLocale, readonly string[]> = {
  th: ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** Bangkok's calendar day for an instant, as midnight UTC of that day. */
function bangkokDay(date: Date): Date {
  return new Date(`${todayInput(date)}T00:00:00.000Z`);
}

function weekdayShort(date: Date, locale: DateLocale): string {
  return WEEKDAYS_SHORT[locale][bangkokDay(date).getUTCDay()];
}

function monthShort(date: Date, locale: DateLocale): string {
  return MONTHS_SHORT[locale][bangkokDay(date).getUTCMonth()];
}

function parts(date: Date, locale: DateLocale, options: Intl.DateTimeFormatOptions) {
  const formatted = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    timeZone: WORKSHOP_TIME_ZONE,
    ...options,
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    formatted.find((part) => part.type === type)?.value ?? "";
  return { pick };
}

/**
 * "20 พฤศจิกายน 2569" / "20 พ.ย. 2569" in Thai; "20 November 2569 BE" /
 * "20 Nov 2569 BE" in English. The parts are assembled by hand so the result
 * does not depend on how a runtime's ICU data spells the era.
 */
export function formatDate(date: Date, locale: DateLocale, style: DateStyle = "long"): string {
  const { pick } = parts(date, locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const month = style === "short" ? monthShort(date, locale) : pick("month");
  const text = `${pick("day")} ${month} ${pick("year")}`;
  return locale === "en" ? `${text} BE` : text;
}

/** 24-hour clock in Bangkok time: "14:05". */
export function formatTime(date: Date): string {
  const { pick } = parts(date, "en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${pick("hour")}:${pick("minute")}`;
}

/** Weekday name: "วันศุกร์" / "Friday". */
export function formatWeekday(date: Date, locale: DateLocale): string {
  return parts(date, locale, { weekday: "long" }).pick("weekday");
}

/**
 * A calendar date with no time, such as the first day of a Contract Holder's
 * period, is stored as midnight UTC of that day (a Postgres DATE). These two
 * turn one into the "YYYY-MM-DD" a date input uses, and back.
 */
export function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "2026-12-07" → that day at midnight UTC, or null if it is not a real date. */
export function parseDateInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || toDateInput(date) !== value ? null : date;
}

/** Today in Bangkok, as a date input value. The server may run in UTC. */
export function todayInput(now: Date = new Date()): string {
  // en-CA writes ISO order, Gregorian, "2026-12-07".
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: WORKSHOP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Day/month/Buddhist-era year in digits, Bangkok time: "07/12/2569". For a
 * file another program reads, where a month name gets in the way.
 */
export function formatDateDigits(date: Date): string {
  const { pick } = parts(date, "th", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${pick("day")}/${pick("month")}/${pick("year")}`;
}

/** Day and month without the year, Bangkok time: "8 ธ.ค." / "8 Dec". */
export function formatDayMonth(date: Date, locale: DateLocale): string {
  const { pick } = parts(date, locale, { day: "numeric" });
  return `${pick("day")} ${monthShort(date, locale)}`;
}

/** Short weekday and day of month, Bangkok time: "จ. 8" / "Mon 8". */
export function formatDayShort(date: Date, locale: DateLocale): string {
  const { pick } = parts(date, locale, { day: "numeric" });
  return `${weekdayShort(date, locale)} ${pick("day")}`;
}

/** A date input value `days` calendar days later: "2026-12-07", 2 → "2026-12-09". */
export function addDaysInput(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateInput(date);
}

/** Short weekday alone, Bangkok time: "จ." / "Mon". For a calendar's column heads. */
export function formatWeekdayShort(date: Date, locale: DateLocale): string {
  return weekdayShort(date, locale);
}

/** Month and Buddhist-era year: "ธันวาคม 2569" / "December 2569 BE". */
export function formatMonthYear(date: Date, locale: DateLocale): string {
  const { pick } = parts(date, locale, { month: "long", year: "numeric" });
  const text = `${pick("month")} ${pick("year")}`;
  return locale === "en" ? `${text} BE` : text;
}
