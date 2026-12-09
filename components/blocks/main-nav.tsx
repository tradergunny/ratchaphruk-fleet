"use client";

import {
  Boxes,
  CalendarDays,
  CarFront,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  Coins,
  Ellipsis,
  FileSpreadsheet,
  House,
  Package,
  Settings,
  TabletSmartphone,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { isNavActive, navFor, type NavKey } from "@/lib/nav";
import { cn } from "@/lib/utils";

const ICONS: Record<NavKey, typeof House> = {
  home: House,
  status: CarFront,
  appointments: CalendarDays,
  requisitions: ClipboardList,
  overview: ChartColumn,
  reports: Coins,
  office: FileSpreadsheet,
  parts: Package,
  stock: Boxes,
  tablet: TabletSmartphone,
  settings: Settings,
};

const PILL = "flex flex-none items-center gap-2 rounded-full px-3.5 py-2 font-medium whitespace-nowrap transition-colors sm:px-[18px]";
const ACTIVE = "fill-primary";
const QUIET = "text-muted-foreground hover:bg-muted hover:text-foreground";

// The mockup's pill nav: the daily pages in the pill, the rest under "More"
// (lib/nav.ts). An item shows only to a role that may open it; the page behind
// it checks again (lib/session.ts), and the data layer after that.
export function MainNav({ role }: { role: StaffRole }) {
  const t = useTranslations();
  const pathname = usePathname();
  // A car's page says where it was opened from (lib/nav.ts).
  const from = useSearchParams().get("from");
  const { front, more } = navFor(role);
  // One destination is not a menu.
  if (front.length + more.length < 2) return null;

  // When the page on screen is one of the hidden ones, "More" carries its name.
  const hidden = more.find((item) => isNavActive(item, pathname, from));
  const HiddenIcon = hidden ? ICONS[hidden.key] : null;

  return (
    <nav
      aria-label={t("shell.mainNav")}
      className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-1.5 shadow-card"
    >
      {front.map((item) => {
        const active = isNavActive(item, pathname, from);
        const Icon = ICONS[item.key];
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(PILL, active ? ACTIVE : QUIET)}
          >
            <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {/* On a phone only the page on screen keeps its word, so the pill fits. */}
            <span className={active ? undefined : "max-sm:sr-only"}>{t(`nav.${item.key}`)}</span>
          </Link>
        );
      })}
      {more.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={hidden ? t("nav.moreOn", { page: t(`nav.${hidden.key}`) }) : undefined}
            className={cn(
              PILL,
              "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              // A long page name gives way on a phone, so the pill stays on screen.
              hidden && "max-sm:min-w-0 max-sm:flex-initial",
              hidden ? ACTIVE : `${QUIET} data-[state=open]:bg-muted data-[state=open]:text-foreground`,
            )}
          >
            {HiddenIcon ? (
              <HiddenIcon className="size-[18px] flex-none" strokeWidth={1.75} aria-hidden />
            ) : (
              <Ellipsis className="size-[18px] sm:hidden" strokeWidth={1.75} aria-hidden />
            )}
            <span className={hidden ? "truncate" : "max-sm:sr-only"}>{hidden ? t(`nav.${hidden.key}`) : t("nav.more")}</span>
            <ChevronDown className={cn("-mr-1 size-4 flex-none", !hidden && "max-sm:hidden")} strokeWidth={1.75} aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={12} className="w-auto min-w-48 rounded-2xl p-1.5 shadow-card">
            {more.map((item) => {
              const active = item === hidden;
              const Icon = ICONS[item.key];
              return (
                <DropdownMenuItem
                  key={item.key}
                  asChild
                  className={cn(
                    "cursor-pointer gap-2 rounded-[11px] px-3.5 py-2.5 text-base font-medium",
                    active ? "bg-primary-soft text-primary" : "text-muted-foreground",
                  )}
                >
                  <Link href={item.href} aria-current={active ? "page" : undefined}>
                    <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                    {t(`nav.${item.key}`)}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
