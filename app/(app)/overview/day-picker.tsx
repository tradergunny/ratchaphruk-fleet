"use client";

import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";

/**
 * The day the Overview shows, as a white pill on the ground. Picking a day
 * goes there at once; without scripts, Enter in the field does the same.
 */
export function DayPicker({ day, max, branchId, label }: { day: string; max: string; branchId: string; label: string }) {
  const router = useRouter();
  return (
    // Keyed so the field follows the day when a link beside it changes it.
    <form key={day} action="/overview" method="get" className="min-w-0 max-sm:flex-1">
      <input type="hidden" name="branch" value={branchId} />
      <label className="flex h-11 items-center gap-2 rounded-full bg-card px-4 font-medium has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
        <CalendarDays className="size-[18px] flex-none text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <span className="sr-only">{label}</span>
        <input
          type="date"
          name="date"
          defaultValue={day}
          max={max}
          required
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value <= max && value !== day) {
              router.push(`/overview?${new URLSearchParams({ branch: branchId, date: value })}`);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-[15px] tabular-nums outline-none"
        />
      </label>
    </form>
  );
}
