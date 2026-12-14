import type { StaffRole } from "@/lib/generated/prisma/enums";

/**
 * Who may do what (decisions 23, 29 and 30). The shape comes from
 * AutomotiveOA's lib/permissions.ts; every entry is this product's own.
 *
 * Every capability check goes through can(), so a rule lives in one place.
 * This table answers "may this role use this screen or action". What rows and
 * columns a role can read at all is enforced separately, at the data layer,
 * by lib/access.ts: hiding a link is never the protection.
 */

export const ROLES = ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const satisfies readonly StaffRole[];

/** Roles that belong to one Branch. A Manager belongs to none and sees all. */
export const BRANCH_ROLES = ["CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const satisfies readonly StaffRole[];

/**
 * Roles that sign in on a Branch's Tablet with their name and a PIN, and have
 * no email login (decision 23). Everyone else signs in with email and
 * password.
 */
export const PIN_ROLES = ["MECHANIC", "STOREKEEPER"] as const satisfies readonly StaffRole[];

export const PERMISSIONS = {
  /** See any price. Mechanic, Storekeeper and Sales never do (decision 29). */
  "price.view": ["MANAGER", "CLERK"],
  /** Add, rename or close a Branch. */
  "branch.manage": ["MANAGER"],
  /** Add staff, change their role or Branch, and set or reset a PIN or password. */
  "staff.manage": ["MANAGER"],
  /** Set a browser up as a Branch's Tablet, or revoke one. A Clerk only for their own Branch. */
  "tablet.manage": ["MANAGER", "CLERK"],
  /** The counter's home screen: the plate box, and open Visits once they exist. */
  "counter.view": ["MANAGER", "CLERK"],
  /** Add a car, change its Contract Holder, name its regular Drivers (issue 13). */
  "car.manage": ["MANAGER", "CLERK"],
  /** Open a Visit when a car arrives (issue 14). */
  "visit.open": ["MANAGER", "CLERK"],
  /** See an open Visit and the work on it (issue 15). */
  "visit.view": ["MANAGER", "CLERK", "MECHANIC"],
  /**
   * Add, change or remove a piece of work on an open Visit (issue 15). A
   * Mechanic only changes the work they added themselves (lib/work.ts).
   */
  "work.record": ["MANAGER", "CLERK", "MECHANIC"],
  /** The Parts List with its prices (issue 16). */
  "parts.view": ["MANAGER", "CLERK"],
  /** Add a part, or change its name or price. */
  "parts.manage": ["MANAGER"],
  /**
   * Record stock of a counted part coming into a Branch's parts room, or a
   * correction, and see what remains there (issue 61). A Storekeeper only
   * at their own Branch. Choosing which parts are counted is "parts.manage".
   */
  "stock.record": ["MANAGER", "STOREKEEPER"],
  /** Ask the parts room for parts (issue 17). */
  "requisition.create": ["MECHANIC"],
  /**
   * The parts room's screen: this Branch's Parts Requisitions, handing parts
   * over, and the Mechanic signing for them on the same Tablet (issues 17, 18).
   */
  "requisition.handle": ["STOREKEEPER"],
  /** Open one Parts Requisition: what was asked for, handed over and signed (issue 18). */
  "requisition.view": ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
  /**
   * The counter's list of Parts Requisitions: those still in the parts room,
   * then the latest signed (issue 23). A Clerk sees their Branch's.
   */
  "requisition.list": ["MANAGER", "CLERK"],
  /** Open the frozen PDF of a signed Parts Requisition (issue 19, decision 27). */
  "requisition.pdf": ["MANAGER", "CLERK", "STOREKEEPER"],
  /** The Daily Overview: one day at one Branch, with the cost of parts used (issue 20). */
  "overview.view": ["MANAGER"],
  /**
   * The status board: every car in the workshop now, at every Branch, and
   * the cars finished today. Read from what staff already record
   * (lib/car-status.ts).
   */
  "status.view": ["MANAGER"],
  /**
   * Download every part handed out and signed for in a date range, with
   * prices, as an Excel file (issue 21, decision 35).
   */
  "parts.export": ["MANAGER"],
  /**
   * Price the work and parts on a Visit, set who pays for each, and close it
   * (issue 23). A closed Visit no longer changes.
   */
  "visit.close": ["MANAGER", "CLERK"],
  /** Print the Repair Bill of a closed Visit (issue 24). It carries prices. */
  "bill.print": ["MANAGER", "CLERK"],
  /** Reopen a closed Visit, with a recorded reason (issue 23). */
  "visit.reopen": ["MANAGER"],
  /**
   * The car's page: one history across Contract Holders and Branches (issue
   * 25). Prices on it only for those who see prices.
   */
  "car.history": ["MANAGER", "CLERK", "MECHANIC"],
  /**
   * The list of every car with its Renter (M9 decision 49). It names people,
   * so it follows the counter.
   */
  "cars.list": ["MANAGER", "CLERK"],
  /**
   * Add photos to an open Visit, and remove them while it is open (issue 26).
   * A Mechanic removes only their own (lib/photos.ts).
   */
  "photo.add": ["MANAGER", "CLERK", "MECHANIC"],
  /**
   * The Manager's lists (issue 27): Contract Mismatches to settle, and the
   * prices the counter changed, with who changed each and from what amount.
   */
  "office.lists": ["MANAGER"],
  /**
   * Download closed Visits for a date range as the office's file, for
   * entering charges into the instalment program (issue 27, decision 7).
   */
  "office.export": ["MANAGER"],
  /**
   * The revenue report (issue 34, ruled 2026-12-08): what closed Visits
   * charged, split by Payer, and what their parts cost. A Clerk sees their
   * own Branch's.
   */
  "reports.view": ["MANAGER", "CLERK"],
  /**
   * Mark that a driver seems to have left a car, so the office hears of it
   * (issue 33, ruled 2026-12-08). Listing and clearing flags is the
   * Manager's, under "office.lists". Nothing changes the contract record.
   */
  "car.flagAbandoned": ["MANAGER", "CLERK"],
  /** Add a Cooperative. */
  "cooperative.manage": ["MANAGER"],
  /** The repair area's home screen on a Tablet. */
  "workfloor.view": ["MECHANIC", "STOREKEEPER"],
  /**
   * Make a one-time link that connects a person's LINE to a car, see who is
   * linked, and unlink them (issue 28, decision 33).
   */
  "line.link": ["MANAGER", "CLERK", "SALES"],
  /**
   * Check that the Workshop's own LINE Official Account is connected (issue
   * 32). Read-only: it never shows the channel's token or secret.
   */
  "line.connection": ["MANAGER"],
  /** Appointments. The only thing Sales sees (decision 29). */
  "appointments.view": ["MANAGER", "CLERK", "SALES"],
  /**
   * Make an Appointment for a car, rebook or cancel it, and record the
   * driver's answer given on the phone (issue 29, decision 33).
   */
  "appointment.make": ["MANAGER", "CLERK", "SALES"],
  /**
   * The cars whose oil change is due by mileage, to book them in, and the
   * cars it cannot be estimated for (issue 31).
   */
  "oilchange.view": ["MANAGER", "CLERK", "SALES"],
  /** The Workshop's own settings: the oil-change interval and which Repair Types are an oil change (issue 31). */
  "workshop.settings": ["MANAGER"],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: StaffRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly StaffRole[]).includes(role);
}

export const isBranchRole = (role: StaffRole) =>
  (BRANCH_ROLES as readonly StaffRole[]).includes(role);

export const isPinRole = (role: StaffRole) =>
  (PIN_ROLES as readonly StaffRole[]).includes(role);

/** Where a role lands after signing in. */
export function homePath(role: StaffRole): string {
  return can(role, "counter.view") || can(role, "workfloor.view") ? "/" : "/appointments";
}
