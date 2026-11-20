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
    month: style,
    year: "numeric",
  });
  const text = `${pick("day")} ${pick("month")} ${pick("year")}`;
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
