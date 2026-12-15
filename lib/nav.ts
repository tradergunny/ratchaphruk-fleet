import type { StaffRole } from "@/lib/generated/prisma/enums";
import { can, type Permission } from "@/lib/permissions";

/**
 * The main menu (DESIGN.md, Navigation; the founder chose "4 + เพิ่มเติม" on
 * 2026-12-08). A role sees only the pages it may open, in this order: daily
 * work first. The first four sit in the pill; the rest go under "More".
 * งานสำนักงาน left the menu on 2026-12-09 (app/(app)/office/page.tsx says why);
 * สถานะรถ and ภาพรวม on 2026-12-10, when they became the Manager's home.
 *
 * A plain module, so the rule can be tested without a browser.
 */
export const NAV_ITEMS = [
  { href: "/", key: "home", any: ["counter.view", "workfloor.view"] },
  { href: "/appointments", key: "appointments", any: ["appointments.view"] },
  // Reached from the Manager's home by whoever has it (founder's choice, 2026-12-09).
  { href: "/requisitions", key: "requisitions", any: ["requisition.list"], unless: "overview.view" },
  { href: "/reports", key: "reports", any: ["reports.view"] },
  { href: "/parts", key: "parts", any: ["parts.view"] },
  // Reached from อะไหล่ by whoever has it (founder's choice, 2026-12-09).
  { href: "/stock", key: "stock", any: ["stock.record"], unless: "parts.view" },
  // Reached from ตั้งค่า by whoever has it (founder's choice, 2026-12-09).
  { href: "/tablet-setup", key: "tablet", any: ["tablet.manage"], unless: "branch.manage" },
  { href: "/settings", key: "settings", any: ["branch.manage"] },
] as const satisfies readonly NavRule[];

/**
 * A menu item: shown to a role holding any of `any`, unless it also holds
 * `unless`, which means the page is already reached from another one.
 */
type NavRule = { href: string; key: string; any: readonly Permission[]; unless?: Permission };

export type NavItem = (typeof NAV_ITEMS)[number];
export type NavKey = NavItem["key"];

/** How many items sit in the pill when the rest go under "More". */
export const NAV_FRONT = 4;

/**
 * What a role's menu shows: `front` in the pill, `more` under "More".
 * Up to five items all fit in the pill: "More" never hides a single page.
 */
export function navFor(role: StaffRole): { front: NavItem[]; more: NavItem[] } {
  const items = NAV_ITEMS.filter(
    (item: NavRule) => item.any.some((permission) => can(role, permission)) && !(item.unless && can(role, item.unless)),
  );
  if (items.length <= NAV_FRONT + 1) return { front: items, more: [] };
  return { front: items.slice(0, NAV_FRONT), more: items.slice(NAV_FRONT) };
}

/** Where a car's page was opened from: its link says so (`?from=`). */
export const CAR_FROM = ["home", "visit", "office", "cars"] as const;
export type CarFrom = (typeof CAR_FROM)[number];

/** The place a car's page was opened from. A link with no word on it came from the home page. */
export function carFrom(value: unknown): CarFrom {
  return CAR_FROM.find((from) => from === value) ?? "home";
}

/** The address of a car's page that remembers where it was opened from. */
export function carHref(carId: string, from: CarFrom, back?: { plate?: string; visit?: string }) {
  const query = new URLSearchParams({ from });
  if (back?.plate) query.set("plate", back.plate);
  if (back?.visit) query.set("visit", back.visit);
  return `/cars/${carId}?${query}`;
}

// A car's page has no menu item of its own. It keeps lit the item of the
// place it was opened from, so the person still knows where they are. A
// Visit's page has no item either, so a car opened from one lights none,
// and neither does one opened from the office lists, out of the menu. The
// list of every car is reached from the home, so a car opened from it
// keeps the home lit.
const CAR_ITEM: Record<CarFrom, string | null> = { home: "/", visit: null, office: null, cars: "/" };

// A page reached from another one keeps that one lit too: Tablets from
// Settings, Stock from Parts, and, for the Manager, Requisitions and a
// Branch's day from the home.
const ALSO_UNDER: Record<string, string> = {
  "/tablet-setup": "/settings",
  "/stock": "/parts",
  "/requisitions": "/",
  "/overview": "/",
  // The list of every car is reached from the home, by whoever has it.
  "/cars": "/",
};

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * Whether the page at `pathname` is this menu item's own page, or a page
 * underneath it. `from` is the address's `?from=`, read only on a car's page.
 */
export function isNavActive(item: Pick<NavItem, "href">, pathname: string, from?: string | null) {
  if (pathname.startsWith("/cars/")) return item.href === CAR_ITEM[carFrom(from)];
  if (item.href === "/") return pathname === "/" || pathname === "/cars";
  return under(pathname, item.href);
}

/**
 * The one item of a menu to light for the page on screen: its own item when
 * the menu has one, otherwise the item of the page it is reached from
 * (ALSO_UNDER). So Requisitions lights the Clerk's ใบเบิก, but the Manager's
 * หน้าแรก, and never both.
 */
export function activeNavItem<T extends Pick<NavItem, "href">>(items: readonly T[], pathname: string, from?: string | null) {
  return (
    items.find((item) => isNavActive(item, pathname, from)) ??
    items.find((item) => Object.entries(ALSO_UNDER).some(([page, owner]) => owner === item.href && under(pathname, page)))
  );
}
