import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { addDaysInput, formatDate, formatDayMonth, formatMonthYear, formatWeekdayShort, parseDateInput } from "@/lib/dates";
import { cn } from "@/lib/utils";

const WEEKS = 5;

/** What one day holds: how many cars are booked, and how many of them still need a call. */
export type DayLoad = { cars: number; followUp: number };

/**
 * The weeks ahead at a glance: five weeks from this week's Sunday (two on a
 * narrow screen), a dot for each car booked on a day, up to three. A day with cars jumps to its list on the page.
 */
export async function MonthCalendar({
  today,
  load,
  locale,
}: {
  /** Today in Bangkok, as "YYYY-MM-DD". */
  today: string;
  load: Map<string, DayLoad>;
  locale: Locale;
}) {
  const t = await getTranslations("appointments");
  const first = addDaysInput(today, -parseDateInput(today)!.getUTCDay());
  const days = Array.from({ length: WEEKS * 7 }, (_, index) => addDaysInput(first, index));
  const month = today.slice(0, 7);
  return (
    <nav aria-label={t("calendar")} className="w-full max-w-[340px] justify-self-center lg:justify-self-end">
      <p className="flex items-baseline justify-between gap-2 px-1">
        <span className="font-semibold">{formatMonthYear(parseDateInput(today)!, locale)}</span>
        <span className="text-[13px] text-muted-foreground">{t("calendarHint")}</span>
      </p>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center" aria-hidden>
        {days.slice(0, 7).map((day) => (
          <span key={day} className="text-xs text-faint">
            {formatWeekdayShort(parseDateInput(day)!, locale)}
          </span>
        ))}
      </div>
      <ol className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day, index) => {
          const date = parseDateInput(day)!;
          const held = load.get(day);
          const isToday = day === today;
          const dim = day < today || day.slice(0, 7) !== month;
          const number = (
            <span
              className={cn(
                "grid size-7 place-items-center rounded-full text-sm tabular-nums",
                isToday && "bg-primary font-semibold text-white",
              )}
            >
              {date.getUTCDate()}
            </span>
          );
          const dots = held && (
            <span className="flex h-1.5 items-center gap-[3px]" aria-hidden>
              {Array.from({ length: Math.min(held.cars, 3) }, (_, index) => (
                <i
                  key={index}
                  className={cn("size-1.5 rounded-full", index < held.followUp ? "bg-warn" : "bg-primary")}
                />
              ))}
            </span>
          );
          const cell = "flex h-12 flex-col items-center justify-start gap-0.5 rounded-[12px] pt-1";
          return (
            // Under the plate box (a narrow screen) two weeks are enough.
            <li key={day} className={index >= 14 ? "max-lg:hidden" : undefined}>
              {held ? (
                <Link
                  href={`#day-${day}`}
                  aria-label={`${formatDate(date, locale)} · ${t("carsBooked", { count: held.cars })}`}
                  className={cn(cell, "bg-primary-soft font-medium text-primary-lo hover:brightness-95")}
                >
                  {number}
                  {dots}
                </Link>
              ) : (
                <span
                  aria-current={isToday ? "date" : undefined}
                  title={formatDayMonth(date, locale)}
                  className={cn(cell, dim ? "text-faint" : "text-foreground")}
                >
                  {number}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
