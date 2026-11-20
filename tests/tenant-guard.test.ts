import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prismaUnscoped } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { forWorkshop, TenantGuardError } from "@/lib/tenant";

/**
 * Proof that reads and writes across tenants fail at the data-access layer.
 * Two Workshops (A, B) are created directly with the unscoped client;
 * everything else goes through forWorkshop() and must stay inside its own
 * Workshop. Copied from AutomotiveOA's tests/tenant-guard.test.ts (decision
 * 39) and cut down to the models this product has. Extend it with every new
 * model: one scoped read, one refused write, and one composite-FK rejection
 * for each relation between tenant-owned rows.
 */

const run = `tg-${Date.now()}`;

let workshopA: { id: string };
let workshopB: { id: string };
let staffA: { id: string };
let staffB: { id: string };
let userA: { id: string };
let userB: { id: string };

beforeAll(async () => {
  workshopA = await prismaUnscoped.workshop.create({ data: { name: `${run} Workshop A` } });
  workshopB = await prismaUnscoped.workshop.create({ data: { name: `${run} Workshop B` } });
  staffA = await prismaUnscoped.staff.create({
    data: { workshopId: workshopA.id, name: `${run} Staff A` },
  });
  staffB = await prismaUnscoped.staff.create({
    data: { workshopId: workshopB.id, name: `${run} Staff B` },
  });
  userA = await prismaUnscoped.user.create({
    data: {
      workshopId: workshopA.id,
      staffId: staffA.id,
      email: `${run}-a@test.local`,
      passwordHash: "x",
      role: "CLERK",
    },
  });
  userB = await prismaUnscoped.user.create({
    data: {
      workshopId: workshopB.id,
      staffId: staffB.id,
      email: `${run}-b@test.local`,
      passwordHash: "x",
      role: "MANAGER",
    },
  });
});

afterAll(async () => {
  const workshopIds = [workshopA.id, workshopB.id];
  await prismaUnscoped.user.deleteMany({ where: { workshopId: { in: workshopIds } } });
  await prismaUnscoped.staff.deleteMany({ where: { workshopId: { in: workshopIds } } });
  await prismaUnscoped.workshop.deleteMany({ where: { id: { in: workshopIds } } });
  await prismaUnscoped.$disconnect();
});

describe("every table is classified for tenancy", () => {
  it("the guard accepts every model in the schema and rejects none as unclassified", async () => {
    // lib/tenant.ts also checks this at compile time; this is the runtime
    // half, so a model added without classification fails here by name.
    const db = forWorkshop(workshopA.id) as unknown as Record<
      string,
      { count: () => Promise<number> }
    >;
    for (const model of Object.values(Prisma.ModelName)) {
      const delegate = model[0]!.toLowerCase() + model.slice(1);
      await expect(db[delegate]!.count(), `model ${model}`).resolves.toBeTypeOf("number");
    }
  });

  it("every table except the tenant's own carries workshop_id", async () => {
    const rows = await prismaUnscoped.$queryRaw<{ table_name: string; scoped: boolean }[]>`
      SELECT t.table_name,
             EXISTS (
               SELECT 1 FROM information_schema.columns c
               WHERE c.table_schema = t.table_schema
                 AND c.table_name = t.table_name
                 AND c.column_name = 'workshop_id'
             ) AS scoped
      FROM information_schema.tables t
      WHERE t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
        AND t.table_name NOT IN ('_prisma_migrations', 'workshops')`;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => !row.scoped).map((row) => row.table_name)).toEqual([]);
  });

  it("a tenant client cannot be made without a Workshop", () => {
    expect(() => forWorkshop("")).toThrow(TenantGuardError);
    expect(() => forWorkshop(undefined as never)).toThrow(TenantGuardError);
  });
});

describe("cross-tenant reads fail", () => {
  it("findMany only returns the scoped Workshop's rows", async () => {
    const staff = await forWorkshop(workshopA.id).staff.findMany({
      where: { name: { startsWith: run } },
    });
    expect(staff.map((s) => s.id)).toEqual([staffA.id]);
  });

  it("findUnique on another Workshop's row returns null", async () => {
    const row = await forWorkshop(workshopA.id).staff.findUnique({ where: { id: staffB.id } });
    expect(row).toBeNull();
  });

  it("findUniqueOrThrow on another Workshop's row throws", async () => {
    await expect(
      forWorkshop(workshopA.id).staff.findUniqueOrThrow({ where: { id: staffB.id } }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("findFirst explicitly targeting another Workshop's id returns null", async () => {
    const row = await forWorkshop(workshopA.id).staff.findFirst({ where: { id: staffB.id } });
    expect(row).toBeNull();
  });

  it("count is scoped", async () => {
    const count = await forWorkshop(workshopA.id).staff.count({
      where: { name: { startsWith: run } },
    });
    expect(count).toBe(1);
  });

  it("users are scoped too, even by their globally unique email", async () => {
    const users = await forWorkshop(workshopB.id).user.findMany({
      where: { email: { startsWith: run } },
    });
    expect(users.map((u) => u.id)).toEqual([userB.id]);
    const own = await forWorkshop(workshopA.id).user.findMany({
      where: { email: { startsWith: run } },
    });
    expect(own.map((u) => u.id)).toEqual([userA.id]);
    expect(
      await forWorkshop(workshopB.id).user.findUnique({
        where: { email: `${run}-a@test.local` },
      }),
    ).toBeNull();
  });

  it("findUnique with a narrow select still works (the guard injects workshopId)", async () => {
    const own = await forWorkshop(workshopA.id).staff.findUnique({
      where: { id: staffA.id },
      select: { id: true },
    });
    expect(own).toEqual({ id: staffA.id });
    expect(
      await forWorkshop(workshopA.id).staff.findUnique({
        where: { id: staffB.id },
        select: { id: true },
      }),
    ).toBeNull();
  });
});

describe("cross-tenant writes fail", () => {
  it("update of another Workshop's row throws and changes nothing", async () => {
    await expect(
      forWorkshop(workshopA.id).staff.update({
        where: { id: staffB.id },
        data: { name: "hijacked" },
      }),
    ).rejects.toThrow(TenantGuardError);
    const untouched = await prismaUnscoped.staff.findUnique({ where: { id: staffB.id } });
    expect(untouched?.name).toBe(`${run} Staff B`);
  });

  it("delete of another Workshop's row throws and deletes nothing", async () => {
    await expect(
      forWorkshop(workshopA.id).user.delete({ where: { id: userB.id } }),
    ).rejects.toThrow(TenantGuardError);
    expect(await prismaUnscoped.user.findUnique({ where: { id: userB.id } })).not.toBeNull();
  });

  it("updateMany cannot reach across Workshops", async () => {
    await forWorkshop(workshopA.id).staff.updateMany({
      where: { name: { startsWith: run } },
      data: { active: false },
    });
    const b = await prismaUnscoped.staff.findUnique({ where: { id: staffB.id } });
    expect(b?.active).toBe(true);
    const a = await prismaUnscoped.staff.findUnique({ where: { id: staffA.id } });
    expect(a?.active).toBe(false);
    await prismaUnscoped.staff.update({ where: { id: staffA.id }, data: { active: true } });
  });

  it("deleteMany cannot reach across Workshops", async () => {
    const extra = await prismaUnscoped.staff.create({
      data: { workshopId: workshopB.id, name: `${run} extra B` },
    });
    const result = await forWorkshop(workshopA.id).staff.deleteMany({
      where: { id: extra.id },
    });
    expect(result.count).toBe(0);
    await prismaUnscoped.staff.delete({ where: { id: extra.id } });
  });

  it("create naming a foreign workshopId throws", async () => {
    await expect(
      forWorkshop(workshopA.id).staff.create({
        data: { workshopId: workshopB.id, name: `${run} smuggled` },
      }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("create without workshopId lands in the scoped Workshop", async () => {
    // Prisma's input types require the Workshop; the guard fills it at
    // runtime, so this exercises the path a type-unsafe caller would hit.
    const created = await forWorkshop(workshopA.id).staff.create({
      data: { name: `${run} created-in-A` } as never,
    });
    expect(created.workshopId).toBe(workshopA.id);
    await prismaUnscoped.staff.delete({ where: { id: created.id } });
  });

  it("createMany rows land in the scoped Workshop, and a foreign one is refused", async () => {
    await forWorkshop(workshopA.id).staff.createMany({
      data: [{ name: `${run} many-1` }, { name: `${run} many-2` }] as never,
    });
    const made = await prismaUnscoped.staff.findMany({
      where: { name: { startsWith: `${run} many-` } },
    });
    expect(made.map((row) => row.workshopId)).toEqual([workshopA.id, workshopA.id]);
    await prismaUnscoped.staff.deleteMany({ where: { id: { in: made.map((row) => row.id) } } });
    await expect(
      forWorkshop(workshopA.id).staff.createMany({
        data: [{ workshopId: workshopB.id, name: `${run} many-evil` }],
      }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("workshopId is immutable through update", async () => {
    await expect(
      forWorkshop(workshopA.id).staff.update({
        where: { id: staffA.id },
        data: { workshopId: workshopB.id },
      }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("upsert cannot take over another Workshop's row", async () => {
    await expect(
      forWorkshop(workshopA.id).staff.upsert({
        where: { id: staffB.id },
        update: { name: "hijacked" },
        create: { id: staffB.id, workshopId: workshopA.id, name: "hijacked" },
      }),
    ).rejects.toThrow();
    const untouched = await prismaUnscoped.staff.findUnique({ where: { id: staffB.id } });
    expect(untouched).toMatchObject({ name: `${run} Staff B`, workshopId: workshopB.id });
  });

  it("unique-where mutations work inside an interactive transaction", async () => {
    await forWorkshop(workshopA.id).$transaction(async (tx) => {
      await tx.staff.update({ where: { id: staffA.id }, data: { name: `${run} Staff A*` } });
    });
    const after = await prismaUnscoped.staff.findUnique({ where: { id: staffA.id } });
    expect(after?.name).toBe(`${run} Staff A*`);
    await prismaUnscoped.staff.update({
      where: { id: staffA.id },
      data: { name: `${run} Staff A` },
    });
  });
});

describe("the Workshop model itself is scoped", () => {
  it("findMany sees only the own Workshop", async () => {
    const workshops = await forWorkshop(workshopA.id).workshop.findMany({
      where: { name: { startsWith: run } },
    });
    expect(workshops.map((w) => w.id)).toEqual([workshopA.id]);
  });

  it("findUnique of another Workshop returns null", async () => {
    expect(
      await forWorkshop(workshopA.id).workshop.findUnique({ where: { id: workshopB.id } }),
    ).toBeNull();
  });

  it("a narrow select on the own Workshop still passes the ownership check", async () => {
    const own = await forWorkshop(workshopA.id).workshop.findUniqueOrThrow({
      where: { id: workshopA.id },
      select: { name: true },
    });
    expect(own).toEqual({ name: `${run} Workshop A` });
    expect(
      await forWorkshop(workshopA.id).workshop.findUnique({
        where: { id: workshopB.id },
        select: { name: true },
      }),
    ).toBeNull();
  });

  it("a tenant client cannot create or delete Workshops", async () => {
    await expect(
      forWorkshop(workshopA.id).workshop.create({ data: { name: `${run} rogue` } }),
    ).rejects.toThrow(TenantGuardError);
    await expect(
      forWorkshop(workshopA.id).workshop.delete({ where: { id: workshopB.id } }),
    ).rejects.toThrow(TenantGuardError);
    await expect(forWorkshop(workshopA.id).workshop.deleteMany({})).rejects.toThrow(
      TenantGuardError,
    );
  });

  it("updating another Workshop throws, and updateMany only reaches the own row", async () => {
    await expect(
      forWorkshop(workshopA.id).workshop.update({
        where: { id: workshopB.id },
        data: { name: "hijacked" },
      }),
    ).rejects.toThrow(TenantGuardError);
    await forWorkshop(workshopA.id).workshop.updateMany({
      where: { name: { startsWith: run } },
      data: { visitSeq: 2000 },
    });
    const b = await prismaUnscoped.workshop.findUnique({ where: { id: workshopB.id } });
    expect(b).toMatchObject({ name: `${run} Workshop B`, visitSeq: 1000 });
  });
});

describe("database-level defense in depth", () => {
  it("the composite FK rejects a User pointing at another Workshop's Staff", async () => {
    const extra = await prismaUnscoped.staff.create({
      data: { workshopId: workshopB.id, name: `${run} unlinked B` },
    });
    await expect(
      prismaUnscoped.user.create({
        data: {
          workshopId: workshopA.id,
          staffId: extra.id, // B's staff under A's Workshop: must be impossible
          email: `${run}-evil@test.local`,
          passwordHash: "x",
          role: "CLERK",
        },
      }),
    ).rejects.toThrow();
    await prismaUnscoped.staff.delete({ where: { id: extra.id } });
  });
});
