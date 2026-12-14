import { describe, expect, it } from "vitest";
import { activeNavItem, carFrom, carHref, isNavActive, NAV_ITEMS, navFor } from "@/lib/nav";

/** The main menu: which pages sit in the pill and which go under "More". */

const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe("the main menu", () => {
  it("gives the Manager five pages, all in the pill: the home holds the status board, the overview and the requisitions", () => {
    const { front, more } = navFor("MANAGER");
    expect(keys(front)).toEqual(["home", "appointments", "reports", "parts", "settings"]);
    expect(more).toEqual([]);
  });

  it("gives the Clerk their own four, with the rest under More", () => {
    const { front, more } = navFor("CLERK");
    expect(keys(front)).toEqual(["home", "appointments", "requisitions", "reports"]);
    expect(keys(more)).toEqual(["parts", "tablet"]);
  });

  it("never hides pages from a role with five or fewer", () => {
    expect(keys(navFor("STOREKEEPER").front)).toEqual(["home", "stock"]);
    for (const role of ["STOREKEEPER", "MECHANIC", "SALES"] as const) {
      expect(navFor(role).more).toEqual([]);
    }
  });

  it("shows a role only what it may open, and every page to someone", () => {
    expect(keys(navFor("SALES").front)).toEqual(["appointments"]);
    expect(keys(navFor("MECHANIC").front)).toEqual(["home"]);
    const manager = navFor("MANAGER");
    // Every page but Requisitions, Tablets and Stock, which the Manager opens from other pages.
    expect(manager.front.length + manager.more.length).toBe(NAV_ITEMS.length - 3);
  });

  it("marks the page on screen, and its pages underneath, but not a look-alike address", () => {
    const parts = NAV_ITEMS.find((item) => item.key === "parts")!;
    const home = NAV_ITEMS.find((item) => item.key === "home")!;
    expect(isNavActive(parts, "/parts")).toBe(true);
    expect(isNavActive(parts, "/parts/import")).toBe(true);
    expect(isNavActive(parts, "/partsroom")).toBe(false);
    expect(isNavActive(home, "/")).toBe(true);
    expect(isNavActive(home, "/parts")).toBe(false);
    // A page reached from another one is not that one's own.
    const settings = NAV_ITEMS.find((item) => item.key === "settings")!;
    const tablet = NAV_ITEMS.find((item) => item.key === "tablet")!;
    expect(isNavActive(tablet, "/tablet-setup")).toBe(true);
    expect(isNavActive(settings, "/tablet-setup")).toBe(false);
    expect(isNavActive(tablet, "/tablet-setupx")).toBe(false);
  });

  it("lights one item only: a page's own, or else the one it is reached from", () => {
    const manager = navFor("MANAGER").front;
    const clerk = [...navFor("CLERK").front, ...navFor("CLERK").more];
    // The Manager reaches Requisitions and a Branch's day from the home.
    expect(activeNavItem(manager, "/requisitions/abc")?.key).toBe("home");
    expect(activeNavItem(manager, "/overview")?.key).toBe("home");
    expect(activeNavItem(manager, "/tablet-setup")?.key).toBe("settings");
    // The Clerk has a menu item of their own for each.
    expect(activeNavItem(clerk, "/requisitions/abc")?.key).toBe("requisitions");
    expect(activeNavItem(clerk, "/tablet-setup")?.key).toBe("tablet");
    expect(activeNavItem(manager, "/visits/abc")).toBeUndefined();
  });

  it("keeps lit, on a car's page, the item of the place it was opened from", () => {
    const home = NAV_ITEMS.find((item) => item.key === "home")!;
    const reports = NAV_ITEMS.find((item) => item.key === "reports")!;
    expect(isNavActive(home, "/cars/abc", "home")).toBe(true);
    expect(isNavActive(reports, "/cars/abc", "home")).toBe(false);
    // A Visit's page has no item of its own, so neither has a car opened from one;
    // nor the office lists, out of the menu.
    expect(isNavActive(home, "/cars/abc", "visit")).toBe(false);
    expect(isNavActive(home, "/cars/abc", "office")).toBe(false);
    expect(NAV_ITEMS.some((item) => item.key === ("office" as string))).toBe(false);
    // A link with no word on it, or a made-up one, came from the home page.
    expect(isNavActive(home, "/cars/abc")).toBe(true);
    expect(isNavActive(home, "/cars/abc", "elsewhere")).toBe(true);
  });

  it("writes a car's address with the way back in it", () => {
    expect(carHref("abc", "office")).toBe("/cars/abc?from=office");
    expect(carHref("abc", "visit", { visit: "v1" })).toBe("/cars/abc?from=visit&visit=v1");
    expect(carHref("abc", "home", { plate: "ทข 3411" })).toBe(`/cars/abc?from=home&plate=${encodeURIComponent("ทข 3411").replace(/%20/g, "+")}`);
    expect(carFrom("office")).toBe("office");
    // The list of every car has no item of its own: it and a car opened from it keep the home lit.
    expect(carHref("abc", "cars")).toBe("/cars/abc?from=cars");
    expect(isNavActive({ href: "/" }, "/cars")).toBe(true);
    expect(isNavActive({ href: "/" }, "/cars/abc", "cars")).toBe(true);
    expect(carFrom(undefined)).toBe("home");
  });
});
