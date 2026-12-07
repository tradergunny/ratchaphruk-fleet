import { prismaUnscoped } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";

/**
 * Tenant-guarded data layer, copied from AutomotiveOA (decision 39) with the
 * tenant renamed from Shop to Workshop.
 *
 * All application code reads and writes tenant data through
 * `forWorkshop(workshopId)`, which returns a Prisma client that scopes every
 * operation to one Workshop at the data-access layer, never through
 * hand-written WHERE clauses in features.
 *
 * The guard is fail-closed:
 * - every model in schema.prisma must be classified below; the `_exhaustive`
 *   check breaks the build when a new model is added unclassified, and the
 *   runtime throws for anything unknown anyway;
 * - operations the guard can't scope (raw queries) are rejected;
 * - a create that names a foreign workshopId throws instead of being
 *   rewritten.
 *
 * Unique-where mutations (update/delete/upsert) enforce ownership by merging
 * the tenant filter into the unique where itself (extended where-unique), so
 * the check and the mutation are ONE atomic statement on the same
 * connection: transaction-safe, no read-then-write window. A target in
 * another Workshop (or a missing one) surfaces as Prisma "record not found"
 * (P2025) and is rethrown as TenantGuardError; upsert's create branch is
 * forced into the scoped Workshop, and a row hiding in another Workshop then
 * trips the unique constraint instead of leaking.
 *
 * Nested writes are not intercepted by Prisma query extensions, so every
 * relation between two tenant-owned models must join on a same-workshop
 * composite FK (today: User→Staff, Staff→Branch, Tablet→{Branch, Staff},
 * Car→Cooperative, ContractPeriod→{Car, Driver}, RegularDriver→{Car, Driver},
 * Visit→{Branch, Car, Staff, Driver}, ContractMismatch→{Branch, Visit, Car, Driver},
 * RepairType→RepairGroup, WorkItem→{Branch, Visit, RepairType, Staff},
 * PartsRequisition→{Branch, Visit, WorkItem, Staff}, RequisitionLine→{Branch,
 * PartsRequisition, Part}, PartCharge→{Branch, Visit, WorkItem, RequisitionLine},
 * VisitReopening→{Branch, Visit, Staff}, VisitPhoto→{Branch, Visit, Staff},
 * LineLink→{Car, Driver, Staff},
 * Appointment→{Branch, Car, RepairType, Driver, Visit, Staff},
 * AppointmentRequest→{Branch, Car, Driver, Appointment},
 * Visit→Staff (closed by),
 * WorkItem→Staff (price changed by),
 * AbandonedCarFlag→{Car, Staff}).
 * The database then rejects any link across Workshops that a nested write
 * could attempt. Keep that rule when adding a model, and prove it in
 * tests/tenant-guard.test.ts.
 *
 * This guard knows only the tenant. What one signed-in person may see inside
 * their Workshop (their Branch, their role's tables, prices) is the job of
 * forStaff() in lib/access.ts, which wraps this client. Screens use that one;
 * forWorkshop() on its own is for the few paths that act for the Workshop as
 * a whole and say so where they do.
 */

/** Models that carry workshop_id and belong to exactly one Workshop. */
const TENANT_OWNED = [
  "Branch",
  "Staff",
  "User",
  "Tablet",
  "Cooperative",
  "Car",
  "Driver",
  "ContractPeriod",
  "RegularDriver",
  "Visit",
  "ContractMismatch",
  "RepairGroup",
  "RepairType",
  "WorkItem",
  "Part",
  "PartsRequisition",
  "RequisitionLine",
  "PartCharge",
  "VisitReopening",
  "VisitPhoto",
  "LineLink",
  "Appointment",
  "AppointmentRequest",
  "StockEntry",
  "AbandonedCarFlag",
] as const satisfies readonly Prisma.ModelName[];

/** The tenant itself: readable/updatable only as the Workshop's own row. */
const WORKSHOP_MODEL = "Workshop" as const satisfies Prisma.ModelName;

type Classified = (typeof TENANT_OWNED)[number] | typeof WORKSHOP_MODEL;
// Compile-time exhaustiveness: adding a model to schema.prisma without
// classifying it here turns this line into a type error.
const _exhaustive: [Prisma.ModelName] extends [Classified] ? true : never = true;
void _exhaustive;

export class TenantGuardError extends Error {
  constructor(message: string) {
    super(`[tenant-guard] ${message}`);
    this.name = "TenantGuardError";
  }
}

const isTenantOwned = (model: string) =>
  (TENANT_OWNED as readonly string[]).includes(model);

const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";

const SCOPED_WHERE_OPS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "updateManyAndReturn",
  "deleteMany",
]);

const UNIQUE_READ_OPS = new Set(["findUnique", "findUniqueOrThrow"]);
const UNIQUE_MUTATION_OPS = new Set(["update", "delete", "upsert"]);

function mergeWhere(args: any, filter: Record<string, string>) {
  return { ...args, where: { AND: [args?.where ?? {}, filter] } };
}

function forceWorkshopIdOnCreate(data: any, workshopId: string) {
  if (data == null || typeof data !== "object") {
    throw new TenantGuardError("create requires a data object");
  }
  if (data.workshop !== undefined) {
    throw new TenantGuardError(
      "set the workshop via scalar workshopId (or omit it), not a nested workshop relation",
    );
  }
  if (data.workshopId != null && data.workshopId !== workshopId) {
    throw new TenantGuardError(
      `create targets workshop ${data.workshopId} from a client scoped to ${workshopId}`,
    );
  }
  return { ...data, workshopId };
}

function rejectWorkshopIdChange(data: any, workshopId: string) {
  if (data != null && typeof data === "object") {
    if (data.workshopId != null && data.workshopId !== workshopId) {
      throw new TenantGuardError("rows never change tenant: workshopId is immutable");
    }
    if (data.workshop !== undefined) {
      throw new TenantGuardError("rows never change tenant: workshop relation is immutable");
    }
  }
  return data;
}

/**
 * The tenant rule as a Prisma extension, so lib/access.ts can stack its own
 * rules around it. Application code does not use this directly.
 */
export function tenantExtension(workshopId: string) {
  if (!workshopId || typeof workshopId !== "string") {
    throw new TenantGuardError("forWorkshop requires a non-empty workshopId");
  }

  return Prisma.defineExtension({
    name: `tenant:${workshopId}`,
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model === WORKSHOP_MODEL) {
            return workshopModelGuard(workshopId, operation, args, query);
          }
          if (isTenantOwned(model)) {
            return tenantModelGuard(workshopId, model, operation, args, query);
          }
          // Fail closed: a model that slipped past classification.
          throw new TenantGuardError(`model ${model} is not classified for tenancy`);
        },
      },
    },
  });
}

/**
 * A Prisma client scoped to one Workshop, and to nothing narrower: it reaches
 * every Branch and every column. Screens use forStaff() in lib/access.ts.
 */
export function forWorkshop(workshopId: string) {
  return prismaUnscoped.$extends(tenantExtension(workshopId));
}

export type TenantDb = ReturnType<typeof forWorkshop>;

async function tenantModelGuard(
  workshopId: string,
  model: string,
  operation: string,
  args: any,
  query: (args: any) => Promise<any>,
) {
  if (SCOPED_WHERE_OPS.has(operation)) {
    if (operation.startsWith("updateMany")) {
      rejectWorkshopIdChange(args?.data, workshopId);
    }
    return query(mergeWhere(args, { workshopId }));
  }

  if (UNIQUE_READ_OPS.has(operation)) {
    // The ownership post-check reads result.workshopId, so a narrow `select`
    // must still fetch it (injected here, stripped again before returning).
    const selected = args?.select;
    const injectWorkshopId = selected != null && selected.workshopId == null;
    const result = await query(
      injectWorkshopId ? { ...args, select: { ...selected, workshopId: true } } : args,
    );
    if (result != null && result.workshopId !== workshopId) {
      if (operation === "findUniqueOrThrow") {
        throw new TenantGuardError(`${model} row not found in workshop ${workshopId}`);
      }
      return null;
    }
    if (injectWorkshopId && result != null) delete result.workshopId;
    return result;
  }

  if (UNIQUE_MUTATION_OPS.has(operation)) {
    const where = { ...args.where, workshopId };
    if (operation === "upsert") {
      rejectWorkshopIdChange(args.update, workshopId);
      // No row in this Workshop: either it truly doesn't exist (create
      // branch, forced into this Workshop) or it belongs to another one (the
      // unique constraint then rejects the create; nothing leaks either way).
      return query({
        ...args,
        where,
        create: forceWorkshopIdOnCreate(args.create, workshopId),
      });
    }
    if (operation === "update") {
      rejectWorkshopIdChange(args.data, workshopId);
    }
    try {
      return await query({ ...args, where });
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new TenantGuardError(`${model} row not found in workshop ${workshopId}`);
      }
      throw error;
    }
  }

  if (operation === "create") {
    return query({ ...args, data: forceWorkshopIdOnCreate(args.data, workshopId) });
  }

  if (operation === "createMany" || operation === "createManyAndReturn") {
    const rows = Array.isArray(args?.data) ? args.data : [args?.data];
    return query({
      ...args,
      data: rows.map((row: any) => forceWorkshopIdOnCreate(row, workshopId)),
    });
  }

  throw new TenantGuardError(`operation ${operation} on ${model} is not tenant-scopable`);
}

async function workshopModelGuard(
  workshopId: string,
  operation: string,
  args: any,
  query: (args: any) => Promise<any>,
) {
  if (SCOPED_WHERE_OPS.has(operation)) {
    if (operation === "deleteMany") {
      throw new TenantGuardError("a tenant client cannot delete workshops");
    }
    // Reads and updateMany alike are narrowed to the Workshop's own row.
    return query(mergeWhere(args, { id: workshopId }));
  }

  if (UNIQUE_READ_OPS.has(operation)) {
    // The ownership post-check reads result.id, so a narrow `select` must
    // still fetch it (injected here, stripped again before returning).
    const selected = args?.select;
    const injectId = selected != null && selected.id == null;
    const result = await query(injectId ? { ...args, select: { ...selected, id: true } } : args);
    if (result != null && result.id !== workshopId) {
      if (operation === "findUniqueOrThrow") {
        throw new TenantGuardError(`workshop ${workshopId} cannot read other workshops`);
      }
      return null;
    }
    if (injectId && result != null) delete result.id;
    return result;
  }

  if (operation === "update") {
    if (args?.where?.id !== workshopId) {
      throw new TenantGuardError("a tenant client can only update its own workshop");
    }
    return query(args);
  }

  // create/createMany/delete/upsert: Workshop lifecycle is platform admin
  // work, never something a tenant-scoped client does.
  throw new TenantGuardError(
    `operation ${operation} on Workshop is not allowed for a tenant client`,
  );
}
