/**
 * Class strings shared by server and client components. They live here, not
 * in a "use client" file: a constant exported from one of those cannot be
 * read by a server component.
 */

export const INPUT_CLASS =
  "h-10 w-full rounded-[12px] border border-input bg-card px-3 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

/** The next step at the end of a row: 44px high for a finger, filled or soft by the classes added to it. */
export const ROW_BUTTON_CLASS =
  "flex h-11 flex-none items-center gap-1.5 rounded-[14px] px-4 text-sm font-medium whitespace-nowrap";
