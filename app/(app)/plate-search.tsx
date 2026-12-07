"use client";

import { Search, X } from "lucide-react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

/**
 * The counter's plate box. Results follow the typing: the box updates the
 * address (?plate=...) and the page finds the cars on the server. Without
 * JavaScript it is an ordinary search form.
 */
export function PlateSearch({ initial, path = "/" }: { initial: string; /** The page that shows the cars found. */ path?: string }) {
  const t = useTranslations("cars");
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const shown = useRef(initial);

  useEffect(() => {
    if (value === shown.current) return;
    const timer = setTimeout(() => {
      shown.current = value;
      const query = value.trim();
      startTransition(() => {
        router.replace(query ? `${path}?plate=${encodeURIComponent(query)}` : path, { scroll: false });
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [value, router, path]);

  // A link elsewhere on the page (an Appointment's row) can choose the plate.
  // The box follows it; its own typing, already sent, is left alone.
  useEffect(() => {
    if (initial.trim() === shown.current.trim()) return;
    shown.current = initial;
    setValue(initial);
  }, [initial]);

  return (
    <Form action={path} className="relative" role="search">
      <label htmlFor="plate" className="sr-only">
        {t("plateLabel")}
      </label>
      <div className="flex h-[62px] items-center gap-3 rounded-[16px] border-2 border-transparent bg-muted px-4 transition-colors focus-within:border-primary focus-within:bg-card">
        <Search
          className={pending ? "size-6 flex-none animate-pulse text-primary" : "size-6 flex-none text-faint"}
          aria-hidden
        />
        <input
          id="plate"
          name="plate"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={t("platePlaceholder")}
          autoComplete="off"
          autoFocus
          enterKeyHint="search"
          className="w-full min-w-0 bg-transparent text-2xl font-semibold tracking-[-0.01em] outline-none placeholder:text-lg placeholder:font-normal placeholder:tracking-normal placeholder:text-faint"
        />
        {value && (
          <button
            type="button"
            onClick={() => setValue("")}
            aria-label={t("clear")}
            className="grid size-9 flex-none place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
        <button type="submit" className="sr-only">
          {t("search")}
        </button>
      </div>
    </Form>
  );
}
