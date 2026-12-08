import type { StaffRole } from "@/lib/generated/prisma/enums";
import { can, type Permission } from "@/lib/permissions";

/**
 * The main menu (DESIGN.md, Navigation; the founder chose "4 + เพิ่มเติม" on
 * 2026-12-08). A role sees only the pages it may open, in this order: daily
 * work first. The first four sit in the pill; the rest go under "More".
 *
 * A plain module, so the rule can be tested without a browser.
 */
export const NAV_ITEMS = [
  { href: "/", key: "home", any: ["counter.view", "workfloor.view"] },
  { href: "/status", key: "status", any: ["status.view"] },
  { href: "/appointments", key: "appointments", any: ["appointments.view"] },
  { href: "/requisitions", key: "requisitions", any: ["requisition.list"] },
  { href: "/overview", key: "overview", any: ["overview.view"] },
  { href: "/reports", key: "reports", any: ["reports.view"] },
  { href: "/office", key: "office", any: ["office.lists", "office.export"] },
  { href: "/parts", key: "parts", any: ["parts.view"] },
  { href: "/stock", key: "stock", any: ["stock.record"] },
  { href: "/tablet-setup", key: "tablet", any: ["tablet.manage"] },
  { href: "/settings", key: "settings", any: ["branch.manage"] },
] as const satisfies readonly { href: string; key: string; any: readonly Permission[] }[];

export type NavItem = (typeof NAV_ITEMS)[number];
export type NavKey = NavItem["key"];

/** How many items sit in the pill when the rest go under "More". */
export const NAV_FRONT = 4;

/**
 * What a role's menu shows: `front` in the pill, `more` under "More".
 * Up to five items all fit in the pill: "More" never hides a single page.
 */
export function navFor(role: StaffRole): { front: NavItem[]; more: NavItem[] } {
  const items = NAV_ITEMS.filter((item) => item.any.some((permission) => can(role, permission)));
  if (items.length <= NAV_FRONT + 1) return { front: items, more: [] };
  return { front: items.slice(0, NAV_FRONT), more: items.slice(NAV_FRONT) };
}

/** Whether the page at `pathname` belongs to this menu item. */
export function isNavActive(item: Pick<NavItem, "href">, pathname: string) {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
