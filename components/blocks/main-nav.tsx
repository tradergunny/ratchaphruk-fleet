"use client";

import { Boxes, CalendarDays, ChartColumn, ClipboardList, Coins, FileSpreadsheet, House, Package, Settings, TabletSmartphone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { can, type Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

// The mockup's pill nav. An item shows only to a role that may open it; the
// page behind it checks again (lib/session.ts), and the data layer after that.
const ITEMS: { href: string; key: string; icon: typeof House; any: Permission[] }[] = [
  { href: "/", key: "home", icon: House, any: ["counter.view", "workfloor.view"] },
  { href: "/overview", key: "overview", icon: ChartColumn, any: ["overview.view"] },
  { href: "/reports", key: "reports", icon: Coins, any: ["reports.view"] },
  { href: "/office", key: "office", icon: FileSpreadsheet, any: ["office.lists", "office.export"] },
  { href: "/requisitions", key: "requisitions", icon: ClipboardList, any: ["requisition.list"] },
  { href: "/appointments", key: "appointments", icon: CalendarDays, any: ["appointments.view"] },
  { href: "/parts", key: "parts", icon: Package, any: ["parts.view"] },
  { href: "/stock", key: "stock", icon: Boxes, any: ["stock.record"] },
  { href: "/tablet-setup", key: "tablet", icon: TabletSmartphone, any: ["tablet.manage"] },
  { href: "/settings", key: "settings", icon: Settings, any: ["branch.manage"] },
];

export function MainNav({ role }: { role: StaffRole }) {
  const t = useTranslations();
  const pathname = usePathname();
  const items = ITEMS.filter((item) => item.any.some((permission) => can(role, permission)));
  // One destination is not a menu.
  if (items.length < 2) return null;

  return (
    <nav
      aria-label={t("shell.mainNav")}
      className="flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-1.5 shadow-card"
    >
      {items.map(({ href, key, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-none items-center gap-2 rounded-full px-3.5 py-2 font-medium whitespace-nowrap transition-colors sm:px-[18px]",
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
