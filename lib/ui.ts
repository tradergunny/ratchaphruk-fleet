/**
 * Class strings shared by server and client components. They live here, not
 * in a "use client" file: a constant exported from one of those cannot be
 * read by a server component.
 */

export const INPUT_CLASS =
  "h-10 w-full rounded-[12px] border border-input bg-card px-3 text-base font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";
