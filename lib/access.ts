import { prismaUnscoped } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { can, ROLES } from "@/lib/permissions";
import { tenantExtension } from "@/lib/tenant";

/**
 * What one signed-in person may read and write (docs/adr/ADR-002).
 *
 * forWorkshop() in lib/tenant.ts keeps one Workshop away from another.
 * forStaff() wraps it and adds the three rules of decisions 29 and 30, at the
 * data-access layer, so that no screen has to remember them:
 *
 * 1. Role. Each table names the roles that may read it and the roles that may
 *    write it. Anything else is refused. Sales, for one, can read almost
 *    nothing.
 * 2. Branch. A Clerk, Mechanic, Storekeeper or Sales person only ever reaches
 *    rows of their own Branch in a Branch-scoped table. A Manager reaches
 *    every Branch.
 * 3. Prices. For a role without "price.view", every field whose name ends in
 *    "Satang" is removed from every answer, however deep it is nested, and a
 *    query that filters, sorts or groups by one is refused, since the order
 *    of rows would give the price away. Money columns are always named
 *    ...Satang (lib/money.ts), which is what makes this rule complete.
 *
 * Secrets (PIN, password and token hashes, and the LINE user a link holds)
 * are removed from every answer for every role, Managers included. Code that
 * checks one uses forWorkshop() directly: lib/pin.ts, lib/tablet.ts, auth.ts
 * and lib/line-link.ts.
 *
 * The guard is fail-closed. A table not listed in POLICY does not compile; an
 * operation it does not know is refused. A person who is not a Manager cannot
 * read or write THROUGH a relation into a Branch-scoped table, because Prisma
 * does not let an extension filter nested rows: such rows are queried
 * directly, where rule 2 applies.
 *
 * A deliberate read across Branches (a car's history shows every Branch's
 * Visits, CONTEXT.md) is not done by loosening this guard. It is done with
 * forWorkshop() in one named function that says why.
 */

export type Actor = {
  workshopId: string;
  /** Null for a Manager, who belongs to no Branch. */
  branchId: string | null;
  role: StaffRole;
};

/**
 * - "workshop": one set of rows for the whole Workshop.
 * - "branch": the table has a branchId column; non-Managers see their own.
 * - "branch-self": the Branch table itself; non-Managers see their own row.
 */
type Scope = "workshop" | "branch" | "branch-self";

type Policy = {
  scope: Scope;
  read: readonly StaffRole[];
  write: readonly StaffRole[];
};

const MANAGER_ONLY = ["MANAGER"] as const;
const COUNTER = ["MANAGER", "CLERK"] as const;
/** Who may read the people behind a car: their names, phones and LINE. */
const SEES_DRIVERS = ["MANAGER", "CLERK", "SALES"] as const;

/**
 * Every table, classified. Adding a model to schema.prisma without adding it
 * here is a type error. When you add one: choose its scope, list the roles,
 * and add its fixture to tests/access.test.ts, which fails until you do.
 */
export const POLICY = {
  // Nobody writes the Workshop row through forStaff(). Opening a Visit takes
  // its number with forWorkshop() instead (lib/visits.ts).
  Workshop: { scope: "workshop", read: ROLES, write: [] },
  Branch: { scope: "branch-self", read: ROLES, write: MANAGER_ONLY },
  Staff: { scope: "branch", read: MANAGER_ONLY, write: MANAGER_ONLY },
  User: { scope: "workshop", read: MANAGER_ONLY, write: MANAGER_ONLY },
  Tablet: {
    scope: "branch",
    read: ["MANAGER", "CLERK"],
    write: ["MANAGER", "CLERK"],
  },
  // Issue 13. Cars and everything about them are Workshop-wide: a car can
  // come to any Branch and its history shows them all (CONTEXT.md: Branch).
  // Everyone may see a car and its Cooperative, since a Visit (and so the
  // Mechanic's and Storekeeper's work) names its car. The people behind it,
  // with their phones and LINE, are for the counter and for Sales, who
  // invites the Contract Holder to an Appointment. Only the counter changes
  // them; only a Manager adds or renames a Cooperative.
  Cooperative: { scope: "workshop", read: ROLES, write: MANAGER_ONLY },
  Car: { scope: "workshop", read: ROLES, write: COUNTER },
  Driver: { scope: "workshop", read: SEES_DRIVERS, write: COUNTER },
  ContractPeriod: { scope: "workshop", read: SEES_DRIVERS, write: COUNTER },
  RegularDriver: { scope: "workshop", read: SEES_DRIVERS, write: COUNTER },
  // Issue 14. A Visit belongs to one Branch. The Mechanic and the
  // Storekeeper work on their Branch's open Visits (issues 15 and 17); only
  // the counter opens and changes one. Opening one takes a Visit number from
  // the Workshop row, which nobody writes through this client: lib/visits.ts
  // does that one write with forWorkshop(), and says why.
  Visit: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
    write: COUNTER,
  },
  // Raised when the counter opens a Visit, in the same write as the Visit
  // (lib/visits.ts, through forWorkshop()). Only the Manager lists and
  // settles them (issue 27): a Clerk can neither read nor change one here.
  ContractMismatch: { scope: "branch", read: MANAGER_ONLY, write: MANAGER_ONLY },
  // Issue 15. The Repair Type list is the Workshop's own and everyone works
  // from it: the Mechanic and the Clerk pick from it, Sales names the work
  // of an Appointment. Only a Manager changes it. Pieces of work belong to
  // the Visit's Branch; the Mechanic records them and the counter can too.
  // The Storekeeper reads them, as a Parts Requisition names one (issue 17).
  RepairGroup: { scope: "workshop", read: ROLES, write: MANAGER_ONLY },
  RepairType: { scope: "workshop", read: ROLES, write: MANAGER_ONLY },
  WorkItem: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
    write: ["MANAGER", "CLERK", "MECHANIC"],
  },
  // Issue 16. One Parts List for the Workshop. The Mechanic picks from it
  // and the Storekeeper hands parts over from it (issues 17 and 18), so they
  // read it, but rule 3 removes its price for them; Sales has no use for it.
  // Only a Manager changes it.
  Part: {
    scope: "workshop",
    read: ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
    write: MANAGER_ONLY,
  },
  // Issue 17. A Parts Requisition and its rows belong to the Branch it was
  // made at. The Mechanic makes it and the Storekeeper hands it over (issue
  // 18); the counter and the Manager read it. None of it carries a price.
  PartsRequisition: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
    write: ["MECHANIC", "STOREKEEPER"],
  },
  RequisitionLine: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "MECHANIC", "STOREKEEPER"],
    write: ["MECHANIC", "STOREKEEPER"],
  },
  // Issue 23. Closing a Visit is the counter's: how each part signed for is
  // charged, and the record of a Manager reopening a closed Visit. Both
  // belong to the Visit's Branch and carry prices or what was charged.
  PartCharge: { scope: "branch", read: COUNTER, write: COUNTER },
  VisitReopening: { scope: "branch", read: COUNTER, write: MANAGER_ONLY },
  // Issue 26. Photos belong to the Visit's Branch. The Mechanic and the
  // counter add them and see them; nobody else has a use for them.
  VisitPhoto: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "MECHANIC"],
    write: ["MANAGER", "CLERK", "MECHANIC"],
  },
  // Issue 28. A person's LINE linked to a car is about the people behind it,
  // so it follows Driver: the counter and Sales make the one-time link,
  // see who is linked, and unlink. Using a link is the LINE webhook's, with
  // forWorkshop() (lib/line-link.ts), since nobody is signed in there.
  LineLink: { scope: "workshop", read: SEES_DRIVERS, write: SEES_DRIVERS },
  // Issue 29. An Appointment is for one Branch: its counter shows today's,
  // and its Sales and Clerk phone or rebook the waiting and missed ones.
  // Sales or the counter make and change it; nothing on it is a price. The
  // driver's answer in LINE is written by the webhook with forWorkshop()
  // (lib/appointments.ts), since nobody is signed in there.
  Appointment: { scope: "branch", read: SEES_DRIVERS, write: SEES_DRIVERS },
  // Issue 30. A driver's own request goes to the Branch they picked in LINE
  // (decision 40): only its Sales and Clerk, and the Manager, see it and
  // answer it. The driver's side is written by the webhook with
  // forWorkshop() (lib/appointment-requests.ts), since nobody is signed in.
  AppointmentRequest: { scope: "branch", read: SEES_DRIVERS, write: SEES_DRIVERS },
  // Issue 61. Stock of a counted part coming into one Branch's parts room.
  // Its Storekeeper and the Manager record it; the counter reads it, to
  // show what remains on the Parts List. It carries no price.
  StockEntry: {
    scope: "branch",
    read: ["MANAGER", "CLERK", "STOREKEEPER"],
    write: ["MANAGER", "STOREKEEPER"],
  },
  // Issue 33. A driver seems to have left a car: Workshop-wide, like the
  // car. The counter flags it and sees the flag on the car; only the
  // Manager lists and clears flags (lib/abandoned-cars.ts checks the role).
  // Its note may name people, so it follows the counter, not Sales or the
  // Tablet roles.
  AbandonedCarFlag: { scope: "workshop", read: COUNTER, write: COUNTER },
} as const satisfies Record<Prisma.ModelName, Policy>;

const policyFor = (model: string): Policy | undefined =>
  (POLICY as Record<string, Policy>)[model];

/** Tables whose rows belong to one Branch. */
export const BRANCH_SCOPED_MODELS = Object.entries(
  POLICY as Record<string, Policy>,
)
  .filter(([, policy]) => policy.scope !== "workshop")
  .map(([model]) => model);

/** A money column. See rule 3 above. */
export const isPriceKey = (key: string) => /Satang$/.test(key);

/** Never returned to anyone through forStaff(). */
const SECRET_KEYS = new Set(["pinHash", "passwordHash", "tokenHash", "lineUserId"]);

export class AccessError extends Error {
  constructor(message: string) {
    super(`[access] ${message}`);
    this.name = "AccessError";
  }
}

const READ_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "count",
  "aggregate",
  "groupBy",
]);

const WRITE_OPS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "upsert",
  "delete",
  "deleteMany",
]);

/** Operations that address one row by a unique key. */
const UNIQUE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "update",
  "delete",
  "upsert",
]);

// ---------------------------------------------------------------- model map

type FieldInfo = { name: string; kind: string; type: string };
type RuntimeDataModel = { models: Record<string, { fields: FieldInfo[] }> };

let relationMap: Map<string, Map<string, string>> | undefined;

/**
 * model → relation field → target model, read from the client's own data
 * model. Prisma keeps it on an internal property; tests/access.test.ts
 * asserts it is there, so an upgrade that moves it fails loudly, and without
 * it nothing is allowed through.
 */
function relations(model: string): Map<string, string> {
  if (!relationMap) {
    const dataModel = (
      prismaUnscoped as unknown as { _runtimeDataModel?: RuntimeDataModel }
    )._runtimeDataModel;
    if (!dataModel?.models) {
      throw new AccessError("the database client's data model is unavailable");
    }
    relationMap = new Map(
      Object.entries(dataModel.models).map(([name, { fields }]) => [
        name,
        new Map(
          fields
            .filter((f) => f.kind === "object")
            .map((f) => [f.name, f.type]),
        ),
      ]),
    );
  }
  const found = relationMap.get(model);
  if (!found) throw new AccessError(`model ${model} is unknown`);
  return found;
}

/** Every model's fields, for the tests that check nothing was left unclassified. */
export function modelFields(): Record<string, FieldInfo[]> {
  relations("Workshop"); // loads, or throws if the data model is unavailable
  const dataModel = (
    prismaUnscoped as unknown as { _runtimeDataModel: RuntimeDataModel }
  )._runtimeDataModel;
  return Object.fromEntries(
    Object.entries(dataModel.models).map(([name, { fields }]) => [
      name,
      fields,
    ]),
  );
}

// ------------------------------------------------------------------ helpers

type Json = Record<string, unknown>;

const isPlainObject = (value: unknown): value is Json =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

/** Does this query argument use a hidden field as a key, at any depth? */
function hiddenKeyIn(
  value: unknown,
  hidden: (key: string) => boolean,
): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = hiddenKeyIn(item, hidden);
      if (hit) return hit;
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const [key, inner] of Object.entries(value)) {
      if (hidden(key)) return key;
      const hit = hiddenKeyIn(inner, hidden);
      if (hit) return hit;
    }
  }
  return null;
}

/** groupBy's `by` and `distinct` name fields as strings. */
function hiddenNameIn(
  value: unknown,
  hidden: (key: string) => boolean,
): string | null {
  const names = Array.isArray(value) ? value : [value];
  return (
    names.find(
      (name): name is string => typeof name === "string" && hidden(name),
    ) ?? null
  );
}

/** Remove hidden fields from an answer, in place, however deep. */
export function stripHidden<T>(value: T, hidden: (key: string) => boolean): T {
  if (Array.isArray(value)) {
    for (const item of value) stripHidden(item, hidden);
  } else if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (hidden(key)) delete value[key];
      else stripHidden(value[key], hidden);
    }
  }
  return value;
}

/** The hidden-field test for one role. */
export function hiddenFor(role: StaffRole): (key: string) => boolean {
  const seesPrices = can(role, "price.view");
  return (key) => SECRET_KEYS.has(key) || (!seesPrices && isPriceKey(key));
}

const RELATION_FILTER_KEYS = new Set(["is", "isNot", "some", "every", "none"]);

// -------------------------------------------------------------------- guard

/**
 * A database client for one signed-in person. Screens and server actions get
 * it from tenantDb() or tenantContext() in lib/session.ts.
 */
export function forStaff(actor: Actor) {
  const { workshopId, role } = actor;
  if (!(ROLES as readonly string[]).includes(role)) {
    throw new AccessError(`unknown role ${String(role)}`);
  }
  const isManager = role === "MANAGER";
  if (isManager && actor.branchId != null) {
    throw new AccessError("a Manager belongs to no Branch");
  }
  if (!isManager && !actor.branchId) {
    throw new AccessError(`a ${role} must belong to a Branch`);
  }
  const branchId = actor.branchId;
  const hidden = hiddenFor(role);
  const hiddenPrice = (key: string) =>
    !can(role, "price.view") && isPriceKey(key);

  /** The rows of a table this person may reach, as a filter. Null: all of them. */
  function branchFilter(policy: Policy): Json | null {
    if (isManager || policy.scope === "workshop") return null;
    return policy.scope === "branch" ? { branchId } : { id: branchId };
  }

  /** May this person step through a relation into `target`? */
  function assertTraversal(from: string, field: string, target: string) {
    const policy = policyFor(target);
    if (!policy) throw new AccessError(`model ${target} is not classified`);
    if (!policy.read.includes(role)) {
      throw new AccessError(
        `a ${role} cannot read ${target} (through ${from}.${field})`,
      );
    }
    if (policy.scope !== "workshop") {
      throw new AccessError(
        `${target} is Branch-scoped: query it directly, not through ${from}.${field}`,
      );
    }
  }

  /** include / select, and `_count` inside them. */
  function checkSelection(model: string, args: unknown) {
    if (!isPlainObject(args)) return;
    const rels = relations(model);
    for (const part of [args.include, args.select]) {
      if (!isPlainObject(part)) continue;
      for (const [key, value] of Object.entries(part)) {
        if (value === false || value == null) continue;
        if (key === "_count") {
          const counted =
            isPlainObject(value) && isPlainObject(value.select)
              ? value.select
              : null;
          // `_count: true` counts every relation: check them all.
          const fields = counted ? Object.keys(counted) : [...rels.keys()];
          for (const field of fields) {
            const target = rels.get(field);
            if (target) assertTraversal(model, field, target);
          }
          continue;
        }
        const target = rels.get(key);
        if (!target) continue; // a scalar
        assertTraversal(model, key, target);
        checkSelection(target, value);
        if (isPlainObject(value)) checkFilter(target, value.where);
      }
    }
  }

  /** where / orderBy / having: no stepping into a Branch-scoped table. */
  function checkFilter(model: string, filter: unknown) {
    if (Array.isArray(filter)) {
      for (const item of filter) checkFilter(model, item);
      return;
    }
    if (!isPlainObject(filter)) return;
    const rels = relations(model);
    for (const [key, value] of Object.entries(filter)) {
      if (key === "AND" || key === "OR" || key === "NOT") {
        checkFilter(model, value);
        continue;
      }
      const target = rels.get(key);
      if (!target) continue;
      assertTraversal(model, key, target);
      if (!isPlainObject(value)) continue;
      const wrapped = Object.keys(value).some((k) =>
        RELATION_FILTER_KEYS.has(k),
      );
      if (wrapped) {
        for (const inner of Object.values(value)) checkFilter(target, inner);
      } else {
        checkFilter(target, value);
      }
    }
  }

  /** create / update payloads. */
  function checkData(
    model: string,
    policy: Policy,
    data: unknown,
    creating: boolean,
  ): unknown {
    if (Array.isArray(data))
      return data.map((row) => checkData(model, policy, row, creating));
    if (!isPlainObject(data))
      throw new AccessError(`${model}: a write needs a data object`);

    const priced = Object.keys(data).find(hiddenPrice);
    if (priced)
      throw new AccessError(`a ${role} cannot write ${model}.${priced}`);

    if (isManager) return data;

    const rels = relations(model);
    const nested = Object.keys(data).find((key) => rels.has(key));
    if (nested) {
      throw new AccessError(
        `${model}.${nested}: write each row directly, not through a relation`,
      );
    }
    if (policy.scope === "branch") {
      if (data.branchId != null && data.branchId !== branchId) {
        throw new AccessError(
          `${model}: a ${role} cannot write to another Branch`,
        );
      }
      if (creating) return { ...data, branchId };
    }
    return data;
  }

  // Order matters: the extension applied FIRST is the outermost. This guard
  // therefore sees the caller's own arguments and refuses before anything
  // else runs; the tenant guard then scopes whatever it lets through.
  // tests/access.test.ts pins the order.
  const tenant = tenantExtension(workshopId);
  return prismaUnscoped
    .$extends({
      name: `staff:${role}`,
      query: {
        $allModels: {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the guard handles every model and operation generically
          async $allOperations({ model, operation, args, query }: any) {
            const policy = policyFor(model);
            if (!policy)
              throw new AccessError(`model ${model} is not classified`);

            const reading = READ_OPS.has(operation);
            if (!reading && !WRITE_OPS.has(operation)) {
              throw new AccessError(
                `operation ${operation} on ${model} is not allowed`,
              );
            }
            const allowed = reading ? policy.read : policy.write;
            if (!allowed.includes(role)) {
              throw new AccessError(
                `a ${role} cannot ${reading ? "read" : "write"} ${model}`,
              );
            }

            // Rule 3 and secrets: nothing hidden may steer the query.
            for (const part of [
              "where",
              "orderBy",
              "having",
              "cursor",
            ] as const) {
              const hit = hiddenKeyIn(args?.[part], hidden);
              if (hit)
                throw new AccessError(
                  `${model}.${hit} cannot be used in ${part}`,
                );
            }
            for (const part of ["by", "distinct"] as const) {
              const hit = hiddenNameIn(args?.[part], hidden);
              if (hit)
                throw new AccessError(
                  `${model}.${hit} cannot be used in ${part}`,
                );
            }

            let next = { ...(args ?? {}) };

            if (!isManager) {
              checkSelection(model, next);
              checkFilter(model, next.where);
              checkFilter(model, next.orderBy);
              checkFilter(model, next.having);
            }

            // Rule 2: narrow to the person's own Branch.
            const filter = branchFilter(policy);
            if (
              filter &&
              operation !== "create" &&
              !operation.startsWith("createMany")
            ) {
              if (UNIQUE_OPS.has(operation)) {
                // Extended where-unique: the unique key stays, the Branch is
                // an extra condition, so a row of another Branch is "not found".
                const where = next.where ?? {};
                const and =
                  where.AND == null
                    ? []
                    : Array.isArray(where.AND)
                      ? where.AND
                      : [where.AND];
                next = { ...next, where: { ...where, AND: [...and, filter] } };
              } else {
                next = { ...next, where: { AND: [next.where ?? {}, filter] } };
              }
            }

            if (operation === "create" || operation.startsWith("createMany")) {
              next = {
                ...next,
                data: checkData(model, policy, next.data, true),
              };
            } else if (
              operation === "update" ||
              operation.startsWith("updateMany")
            ) {
              next = {
                ...next,
                data: checkData(model, policy, next.data, false),
              };
            } else if (operation === "upsert") {
              next = {
                ...next,
                create: checkData(model, policy, next.create, true),
                update: checkData(model, policy, next.update, false),
              };
            }

            return stripHidden(await query(next), hidden);
          },
        },
      },
    })
    .$extends(tenant);
}

export type StaffDb = ReturnType<typeof forStaff>;
