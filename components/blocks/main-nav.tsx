"use client";

import { House } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

// The mockup's pill nav. One destination until the next issues add theirs.
const ITEMS = [{ href: "/", key: "home", icon: House }] as const;

export function MainNav() {
  const t = useTranslations();
  const pathname = usePathname();

  return (
    <nav aria-label={t("shell.mainNav")} className="flex gap-0.5 rounded-full bg-card p-1.5 shadow-card">
      {ITEMS.map(({ href, key, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-full px-[18px] py-2 font-medium transition-colors",
              active ? "fill-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {t(`nav.${key}`)}
          </Link>
        );
      })}
    </nav>
  );
}
