"use client";

import { Search, X } from "lucide-react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * The counter's plate box. Results follow the typing: the box updates the
 * address (?plate=...) and the page finds the cars on the server. Without
 * JavaScript it is an ordinary search form.
 *
 * At a page's head (the Manager's home) it is a slim white field instead,
 * reached from anywhere on the page with Ctrl K (⌘K on a Mac).
 */
export function PlateSearch({
  initial,
  path = "/",
  head = false,
  placeholder,
}: {
  initial: string;
  /** The page that shows the cars found. */
  path?: string;
  /** The slim field at a page's head, rather than the counter's large box. */
  head?: boolean;
  placeholder?: string;
}) {
  const t = useTranslations("cars");
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const shown = useRef(initial);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!head) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [head]);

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
      <div
        className={
          head
            ? "flex h-12 items-center gap-2.5 rounded-full border-2 border-transparent bg-card pr-2 pl-4 shadow-card transition-colors focus-within:border-primary"
            : "flex h-[62px] items-center gap-3 rounded-[16px] border-2 border-transparent bg-muted px-4 transition-colors focus-within:border-primary focus-within:bg-card"
        }
      >
        <Search
          className={cn(head ? "size-5" : "size-6", "flex-none", pending ? "animate-pulse text-primary" : "text-faint")}
          aria-hidden
        />
        <input
          ref={input}
          id="plate"
          name="plate"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={placeholder ?? t("platePlaceholder")}
          autoComplete="off"
          // At a page's head the field waits to be chosen, unless a plate is being typed.
          autoFocus={!head || initial !== ""}
          enterKeyHint="search"
          className={cn(
            "w-full min-w-0 bg-transparent outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-faint",
            head
              ? "text-[17px] font-medium placeholder:text-base"
              : "text-2xl font-semibold tracking-[-0.01em] placeholder:text-lg",
          )}
        />
        {value ? (
          <button
            type="button"
            onClick={() => {
              setValue("");
              input.current?.focus();
            }}
            aria-label={t("clear")}
            className={cn(
              "grid size-9 flex-none place-items-center rounded-full text-muted-foreground hover:text-foreground",
              head ? "hover:bg-muted" : "hover:bg-card",
            )}
          >
            <X className="size-5" aria-hidden />
          </button>
        ) : (
          head && (
            <kbd aria-hidden className="mr-1.5 flex-none rounded-[6px] bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground max-sm:hidden">
              {t("shortcut")}
            </kbd>
          )
        )}
        <button type="submit" className="sr-only">
          {t("search")}
        </button>
      </div>
    </Form>
  );
}
