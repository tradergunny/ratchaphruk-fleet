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
    data: { workshopId: workshopA.id, name: `${run} Staff A`, role: "MANAGER" },
  });
  staffB = await prismaUnscoped.staff.create({
    data: { workshopId: workshopB.id, name: `${run} Staff B`, role: "MANAGER" },
  });
  userA = await prismaUnscoped.user.create({
    data: {
      workshopId: workshopA.id,
      staffId: staffA.id,
      email: `${run}-a@test.local`,
      passwordHash: "x",
    },
  });
  userB = await prismaUnscoped.user.create({
    data: {
      workshopId: workshopB.id,
      staffId: staffB.id,
      email: `${run}-b@test.local`,
      passwordHash: "x",
    },
  });
});

afterAll(async () => {
  const workshopIds = [workshopA.id, workshopB.id];
  const inThem = { where: { workshopId: { in: workshopIds } } };
  await prismaUnscoped.partCharge.deleteMany(inThem);
  await prismaUnscoped.visitReopening.deleteMany(inThem);
  await prismaUnscoped.visitPhoto.deleteMany(inThem);
  await prismaUnscoped.appointmentRequest.deleteMany(inThem);
  await prismaUnscoped.appointment.deleteMany(inThem);
  await prismaUnscoped.requisitionLine.deleteMany(inThem);
  await prismaUnscoped.partsRequisition.deleteMany(inThem);
  await prismaUnscoped.part.deleteMany(inThem);
  await prismaUnscoped.workItem.deleteMany(inThem);
  await prismaUnscoped.repairType.deleteMany(inThem);
  await prismaUnscoped.repairGroup.deleteMany(inThem);
  await prismaUnscoped.contractMismatch.deleteMany(inThem);
  await prismaUnscoped.visit.deleteMany(inThem);
  await prismaUnscoped.lineLink.deleteMany(inThem);
  await prismaUnscoped.abandonedCarFlag.deleteMany(inThem);
  await prismaUnscoped.regularDriver.deleteMany(inThem);
  await prismaUnscoped.contractPeriod.deleteMany(inThem);
  await prismaUnscoped.car.deleteMany(inThem);
  await prismaUnscoped.driver.deleteMany(inThem);
  await prismaUnscoped.cooperative.deleteMany(inThem);
  await prismaUnscoped.tablet.deleteMany({ where: { workshopId: { in: workshopIds } } });
  await prismaUnscoped.user.deleteMany({ where: { workshopId: { in: workshopIds } } });
  await prismaUnscoped.staff.deleteMany({ where: { workshopId: { in: workshopIds } } });
  await prismaUnscoped.branch.deleteMany({ where: { workshopId: { in: workshopIds } } });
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
      data: { workshopId: workshopB.id, name: `${run} extra B`, role: "MANAGER" },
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
        data: { workshopId: workshopB.id, name: `${run} smuggled`, role: "MANAGER" },
      }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("create without workshopId lands in the scoped Workshop", async () => {
    // Prisma's input types require the Workshop; the guard fills it at
    // runtime, so this exercises the path a type-unsafe caller would hit.
    const created = await forWorkshop(workshopA.id).staff.create({
      data: { name: `${run} created-in-A`, role: "MANAGER" } as never,
    });
    expect(created.workshopId).toBe(workshopA.id);
    await prismaUnscoped.staff.delete({ where: { id: created.id } });
  });

  it("createMany rows land in the scoped Workshop, and a foreign one is refused", async () => {
    await forWorkshop(workshopA.id).staff.createMany({
      data: [
        { name: `${run} many-1`, role: "MANAGER" },
        { name: `${run} many-2`, role: "MANAGER" },
      ] as never,
    });
    const made = await prismaUnscoped.staff.findMany({
      where: { name: { startsWith: `${run} many-` } },
    });
    expect(made.map((row) => row.workshopId)).toEqual([workshopA.id, workshopA.id]);
    await prismaUnscoped.staff.deleteMany({ where: { id: { in: made.map((row) => row.id) } } });
    await expect(
      forWorkshop(workshopA.id).staff.createMany({
        data: [{ workshopId: workshopB.id, name: `${run} many-evil`, role: "MANAGER" }],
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
        create: { id: staffB.id, workshopId: workshopA.id, name: "hijacked", role: "MANAGER" },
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
      data: { workshopId: workshopB.id, name: `${run} unlinked B`, role: "MANAGER" },
    });
    await expect(
      prismaUnscoped.user.create({
        data: {
          workshopId: workshopA.id,
          staffId: extra.id, // B's staff under A's Workshop: must be impossible
          email: `${run}-evil@test.local`,
          passwordHash: "x",
        },
      }),
    ).rejects.toThrow();
    await prismaUnscoped.staff.delete({ where: { id: extra.id } });
  });
});

describe("issue 12 models are scoped (Branch, Tablet) and pinned to their Workshop", () => {
  let branchA: { id: string };
  let branchB: { id: string };

  beforeAll(async () => {
    // The SAME Branch name in both Workshops on purpose: names are per Workshop.
    branchA = await prismaUnscoped.branch.create({
      data: { workshopId: workshopA.id, name: `${run} สาขา 1` },
    });
    branchB = await prismaUnscoped.branch.create({
      data: { workshopId: workshopB.id, name: `${run} สาขา 1` },
    });
    await prismaUnscoped.tablet.create({
      data: {
        workshopId: workshopB.id,
        branchId: branchB.id,
        name: "ชั้น 1",
        tokenHash: `${run}-hash-b`,
        pairedByStaffId: staffB.id,
      },
    });
  });

  it("Branches: findMany stays inside the Workshop; another's is not found", async () => {
    const own = await forWorkshop(workshopA.id).branch.findMany({});
    expect(own.map((b) => b.id)).toEqual([branchA.id]);
    expect(
      await forWorkshop(workshopA.id).branch.findUnique({ where: { id: branchB.id } }),
    ).toBeNull();
    await expect(
      forWorkshop(workshopA.id).branch.update({ where: { id: branchB.id }, data: { name: "x" } }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("a Branch name is unique in one Workshop only", async () => {
    await expect(
      prismaUnscoped.branch.create({ data: { workshopId: workshopA.id, name: `${run} สาขา 1` } }),
    ).rejects.toThrow();
  });

  it("Tablets: another Workshop's are invisible, even by token hash", async () => {
    expect(await forWorkshop(workshopA.id).tablet.findMany({})).toEqual([]);
    expect(
      await forWorkshop(workshopA.id).tablet.findUnique({ where: { tokenHash: `${run}-hash-b` } }),
    ).toBeNull();
  });

  it("the composite FKs reject Staff or a Tablet placed in another Workshop's Branch", async () => {
    await expect(
      prismaUnscoped.staff.create({
        data: { workshopId: workshopA.id, branchId: branchB.id, name: "evil", role: "CLERK" },
      }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.tablet.create({
        data: {
          workshopId: workshopA.id,
          branchId: branchB.id, // B's Branch under A's Workshop
          name: "evil",
          tokenHash: `${run}-hash-evil-1`,
          pairedByStaffId: staffA.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.tablet.create({
        data: {
          workshopId: workshopA.id,
          branchId: branchA.id,
          name: "evil",
          tokenHash: `${run}-hash-evil-2`,
          pairedByStaffId: staffB.id, // B's Staff under A's Workshop
        },
      }),
    ).rejects.toThrow();
  });

  it("the database holds the rule: a Manager has no Branch, everyone else has one", async () => {
    for (const role of ["CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const) {
      await expect(
        prismaUnscoped.staff.create({
          data: { workshopId: workshopA.id, name: `${run} no-branch`, role },
        }),
        role,
      ).rejects.toThrow();
    }
    await expect(
      prismaUnscoped.staff.create({
        data: { workshopId: workshopA.id, branchId: branchA.id, name: `${run} m`, role: "MANAGER" },
      }),
    ).rejects.toThrow();
    const ok = await prismaUnscoped.staff.create({
      data: { workshopId: workshopA.id, branchId: branchA.id, name: `${run} clerk`, role: "CLERK" },
    });
    await prismaUnscoped.staff.delete({ where: { id: ok.id } });
  });
});

describe("issue 13 models are scoped (cars and their people) and pinned to their Workshop", () => {
  const ids = {} as Record<"coopA" | "coopB" | "carA" | "carB" | "driverA" | "driverB", string>;

  beforeAll(async () => {
    for (const [key, workshopId] of [
      ["A", workshopA.id],
      ["B", workshopB.id],
    ] as const) {
      const coop = await prismaUnscoped.cooperative.create({
        data: { workshopId, name: `${run} สหกรณ์` },
      });
      // The SAME plate in both Workshops on purpose: plates are per Workshop.
      const car = await prismaUnscoped.car.create({
        data: { workshopId, plate: "9ทก9999", cooperativeId: coop.id },
      });
      const driver = await prismaUnscoped.driver.create({
        data: { workshopId, name: `${run} คนขับ ${key}` },
      });
      await prismaUnscoped.contractPeriod.create({
        data: { workshopId, carId: car.id, driverId: driver.id, startsOn: new Date("2026-01-01") },
      });
      await prismaUnscoped.regularDriver.create({
        data: { workshopId, carId: car.id, driverId: driver.id },
      });
      ids[`coop${key}`] = coop.id;
      ids[`car${key}`] = car.id;
      ids[`driver${key}`] = driver.id;
    }
  });

  it("each Workshop sees only its own cars, Cooperatives and people", async () => {
    const db = forWorkshop(workshopA.id);
    expect((await db.car.findMany({ where: { plate: "9ทก9999" } })).map((c) => c.id)).toEqual([ids.carA]);
    expect((await db.cooperative.findMany({})).map((c) => c.id)).toEqual([ids.coopA]);
    expect((await db.driver.findMany({})).map((d) => d.id)).toEqual([ids.driverA]);
    expect((await db.contractPeriod.findMany({})).map((p) => p.carId)).toEqual([ids.carA]);
    expect((await db.regularDriver.findMany({})).map((r) => r.carId)).toEqual([ids.carA]);
    expect(await db.car.findUnique({ where: { id: ids.carB } })).toBeNull();
    await expect(
      db.driver.update({ where: { id: ids.driverB }, data: { name: "x" } }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("a plate is unique in one Workshop only", async () => {
    await expect(
      prismaUnscoped.car.create({
        data: { workshopId: workshopA.id, plate: "9ทก9999", cooperativeId: ids.coopA },
      }),
    ).rejects.toThrow();
  });

  it("the database refuses a plate that was not normalized", async () => {
    for (const plate of ["9ทก 1", "9ทก-1", "9ทก.1", "9ab1", ""]) {
      await expect(
        prismaUnscoped.car.create({
          data: { workshopId: workshopA.id, plate, cooperativeId: ids.coopA },
        }),
        plate,
      ).rejects.toThrow();
    }
  });

  it("the composite FKs reject a link to another Workshop's Cooperative, car or Driver", async () => {
    await expect(
      prismaUnscoped.car.create({
        data: { workshopId: workshopA.id, plate: "9ทก1", cooperativeId: ids.coopB },
      }),
    ).rejects.toThrow();
    const start = new Date("2026-02-01");
    for (const [carId, driverId] of [
      [ids.carB, ids.driverA],
      [ids.carA, ids.driverB],
    ]) {
      await expect(
        prismaUnscoped.contractPeriod.create({
          data: { workshopId: workshopA.id, carId: carId!, driverId: driverId!, startsOn: start, endsOn: start },
        }),
      ).rejects.toThrow();
      await expect(
        prismaUnscoped.regularDriver.create({
          data: { workshopId: workshopA.id, carId: carId!, driverId: driverId! },
        }),
      ).rejects.toThrow();
    }
  });

  it("issue 28: a LINE link points only into the same Workshop", async () => {
    const link = {
      workshopId: workshopA.id,
      carId: ids.carA!,
      driverId: ids.driverA!,
      tokenHash: `${run}-line`,
      createdByStaffId: staffA.id,
      createdByName: "x",
      expiresAt: new Date(Date.now() + 60_000),
    };
    for (const wrong of [{ carId: ids.carB! }, { driverId: ids.driverB! }, { createdByStaffId: staffB.id }]) {
      await expect(prismaUnscoped.lineLink.create({ data: { ...link, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
    }
    const made = await forWorkshop(workshopA.id).lineLink.create({ data: link });
    expect((await forWorkshop(workshopB.id).lineLink.findMany({})).map((l) => l.id)).not.toContain(made.id);
    await expect(
      forWorkshop(workshopB.id).lineLink.update({ where: { id: made.id }, data: { createdByName: "y" } }),
    ).rejects.toThrow(TenantGuardError);
    await prismaUnscoped.lineLink.delete({ where: { id: made.id } });
  });

  it("issue 33: a flag on an abandoned car points only into the same Workshop", async () => {
    const flag = {
      workshopId: workshopA.id,
      carId: ids.carA!,
      flaggedByStaffId: staffA.id,
      flaggedByName: "x",
    };
    for (const wrong of [{ carId: ids.carB! }, { flaggedByStaffId: staffB.id }]) {
      await expect(prismaUnscoped.abandonedCarFlag.create({ data: { ...flag, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
    }
    await expect(
      prismaUnscoped.abandonedCarFlag.create({
        data: { ...flag, clearedAt: new Date(), clearedByStaffId: staffB.id, clearedByName: "x" },
      }),
    ).rejects.toThrow();
    const made = await forWorkshop(workshopA.id).abandonedCarFlag.create({ data: flag });
    expect((await forWorkshop(workshopB.id).abandonedCarFlag.findMany({})).map((r) => r.id)).not.toContain(made.id);
    await expect(
      forWorkshop(workshopB.id).abandonedCarFlag.update({ where: { id: made.id }, data: { note: "y" } }),
    ).rejects.toThrow(TenantGuardError);
    await prismaUnscoped.abandonedCarFlag.delete({ where: { id: made.id } });
  });
});

describe("issue 14 models are scoped (Visit, ContractMismatch) and pinned to their Workshop", () => {
  const made = {} as Record<"A" | "B", { branch: string; car: string; visit: string }>;

  beforeAll(async () => {
    for (const [key, workshopId, staffId] of [
      ["A", workshopA.id, staffA.id],
      ["B", workshopB.id, staffB.id],
    ] as const) {
      const branch = await prismaUnscoped.branch.create({ data: { workshopId, name: `${run} สาขา V` } });
      const coop = await prismaUnscoped.cooperative.create({ data: { workshopId, name: `${run} สหกรณ์ V` } });
      const car = await prismaUnscoped.car.create({ data: { workshopId, plate: "9ทว1", cooperativeId: coop.id } });
      // The SAME Visit number in both Workshops on purpose: numbers are per Workshop.
      const visit = await prismaUnscoped.visit.create({
        data: {
          workshopId,
          branchId: branch.id,
          carId: car.id,
          number: 1001,
          openedByStaffId: staffId,
          openedByName: "x",
          mileageKm: 1,
          symptom: "x",
          chargedName: "x",
          // Closed, so the refusals below come from the FKs and not from
          // the one-open-Visit-per-car index.
          closedAt: new Date(),
          closedByStaffId: staffId,
          closedByName: "x",
          noRepairReason: "x",
        },
      });
      await prismaUnscoped.contractMismatch.create({
        data: { workshopId, branchId: branch.id, visitId: visit.id, carId: car.id, chargedName: "x" },
      });
      made[key] = { branch: branch.id, car: car.id, visit: visit.id };
    }
  });

  describe("issue 15 models (RepairGroup, RepairType, WorkItem)", () => {
    const list = {} as Record<"A" | "B", { group: string; type: string; work: string }>;

    beforeAll(async () => {
      for (const [key, workshopId, staffId] of [
        ["A", workshopA.id, staffA.id],
        ["B", workshopB.id, staffB.id],
      ] as const) {
        // The SAME names in both Workshops on purpose: each list is its own.
        const group = await prismaUnscoped.repairGroup.create({ data: { workshopId, name: "เบรก" } });
        const type = await prismaUnscoped.repairType.create({
          data: { workshopId, groupId: group.id, name: "เปลี่ยนผ้าเบรกหน้า" },
        });
        const work = await prismaUnscoped.workItem.create({
          data: {
            workshopId,
            branchId: made[key].branch,
            visitId: made[key].visit,
            repairTypeId: type.id,
            title: "x",
            addedByStaffId: staffId,
            addedByName: "x",
          },
        });
        list[key] = { group: group.id, type: type.id, work: work.id };
      }
    });

    it("each Workshop sees only its own Repair Types and work", async () => {
      const db = forWorkshop(workshopA.id);
      expect((await db.repairGroup.findMany({})).map((g) => g.id)).toEqual([list.A.group]);
      expect((await db.repairType.findMany({})).map((t) => t.id)).toEqual([list.A.type]);
      expect((await db.workItem.findMany({})).map((w) => w.id)).toEqual([list.A.work]);
      await expect(
        db.workItem.update({ where: { id: list.B.work }, data: { title: "x" } }),
      ).rejects.toThrow(TenantGuardError);
      await expect(
        db.repairType.update({ where: { id: list.B.type }, data: { name: "x" } }),
      ).rejects.toThrow(TenantGuardError);
    });

    it("the composite FKs reject a Repair Type or piece of work that points into another Workshop", async () => {
      await expect(
        prismaUnscoped.repairType.create({ data: { workshopId: workshopA.id, groupId: list.B.group, name: "y" } }),
      ).rejects.toThrow();
      const work = {
        workshopId: workshopA.id,
        branchId: made.A.branch,
        visitId: made.A.visit,
        title: "x",
        addedByStaffId: staffA.id,
        addedByName: "x",
      };
      for (const wrong of [
        { branchId: made.B.branch },
        { visitId: made.B.visit },
        { repairTypeId: list.B.type },
        { addedByStaffId: staffB.id },
      ]) {
        await expect(prismaUnscoped.workItem.create({ data: { ...work, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
      }
    });

    describe("issue 17 models (PartsRequisition, RequisitionLine)", () => {
      const req = {} as Record<"A" | "B", { requisition: string; line: string; part: string }>;

      beforeAll(async () => {
        for (const [key, workshopId, staffId] of [
          ["A", workshopA.id, staffA.id],
          ["B", workshopB.id, staffB.id],
        ] as const) {
          const part = await prismaUnscoped.part.create({ data: { workshopId, name: `${run} น็อต`, priceSatang: 100 } });
          const requisition = await prismaUnscoped.partsRequisition.create({
            data: {
              workshopId,
              branchId: made[key].branch,
              visitId: made[key].visit,
              workItemId: list[key].work,
              requestedByStaffId: staffId,
              requestedByName: "x",
            },
          });
          const line = await prismaUnscoped.requisitionLine.create({
            data: {
              workshopId,
              branchId: made[key].branch,
              requisitionId: requisition.id,
              partId: part.id,
              name: "x",
              quantity: 1,
              position: 0,
            },
          });
          req[key] = { requisition: requisition.id, line: line.id, part: part.id };
        }
      });

      it("each Workshop sees only its own requisitions and their rows", async () => {
        const db = forWorkshop(workshopA.id);
        expect((await db.partsRequisition.findMany({})).map((r) => r.id)).toEqual([req.A.requisition]);
        expect((await db.requisitionLine.findMany({})).map((l) => l.id)).toEqual([req.A.line]);
        await expect(
          db.requisitionLine.update({ where: { id: req.B.line }, data: { quantity: 9 } }),
        ).rejects.toThrow(TenantGuardError);
      });

      it("the composite FKs reject a requisition or row that points into another Workshop", async () => {
        const requisition = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          requestedByStaffId: staffA.id,
          requestedByName: "x",
        };
        for (const wrong of [
          { branchId: made.B.branch },
          { requestedByStaffId: staffB.id },
          { visitId: made.B.visit, workItemId: list.A.work },
          { visitId: made.A.visit, workItemId: list.B.work },
        ]) {
          await expect(
            prismaUnscoped.partsRequisition.create({ data: { ...requisition, ...wrong } }),
            JSON.stringify(wrong),
          ).rejects.toThrow();
        }
        const line = { workshopId: workshopA.id, branchId: made.A.branch, requisitionId: req.A.requisition, name: "x", quantity: 1, position: 1 };
        for (const wrong of [{ branchId: made.B.branch }, { requisitionId: req.B.requisition }, { partId: req.B.part }]) {
          await expect(prismaUnscoped.requisitionLine.create({ data: { ...line, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
      });

      it("the database holds a requisition to a car with its work, or to neither", async () => {
        const requisition = { workshopId: workshopA.id, branchId: made.A.branch, requestedByStaffId: staffA.id, requestedByName: "x" };
        await expect(prismaUnscoped.partsRequisition.create({ data: { ...requisition, visitId: made.A.visit } })).rejects.toThrow();
        await expect(prismaUnscoped.partsRequisition.create({ data: { ...requisition, workItemId: list.A.work } })).rejects.toThrow();
        await expect(
          prismaUnscoped.requisitionLine.create({
            data: { workshopId: workshopA.id, branchId: made.A.branch, requisitionId: req.A.requisition, name: "x", quantity: 0, position: 2 },
          }),
        ).rejects.toThrow();
      });

      it("issue 18: handover and signature point only into the same Workshop, and each step is whole", async () => {
        const handed = { status: "HANDED_OVER" as const, handedOverByName: "x", handedOverAt: new Date() };
        // Who handed over and who signed must be staff of this Workshop.
        await expect(
          prismaUnscoped.partsRequisition.update({
            where: { id: req.A.requisition },
            data: { ...handed, handedOverByStaffId: staffB.id },
          }),
        ).rejects.toThrow();
        // A part handed over must be on this Workshop's Parts List.
        await expect(
          prismaUnscoped.requisitionLine.update({
            where: { id: req.A.line },
            data: { givenPartId: req.B.part, givenName: "x", givenQuantity: 1 },
          }),
        ).rejects.toThrow();
        // A step never half-recorded: handed over without who, signed without a signature.
        await expect(
          prismaUnscoped.partsRequisition.update({ where: { id: req.A.requisition }, data: { status: "HANDED_OVER" } }),
        ).rejects.toThrow();
        await expect(
          prismaUnscoped.partsRequisition.update({
            where: { id: req.A.requisition },
            data: { ...handed, handedOverByStaffId: staffA.id, status: "SIGNED", receivedByStaffId: staffA.id, receivedByName: "x", signedAt: new Date() },
          }),
        ).rejects.toThrow();
        // What was handed over is named and counted together, and never below 0.
        for (const wrong of [
          { givenQuantity: 1 },
          { givenName: "x" },
          { givenName: "x", givenQuantity: -1 },
          { givenName: " ", givenQuantity: 1 },
        ]) {
          await expect(
            prismaUnscoped.requisitionLine.update({ where: { id: req.A.line }, data: wrong }),
            JSON.stringify(wrong),
          ).rejects.toThrow();
        }
        const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: req.A.requisition } });
        expect(row.status).toBe("WAITING");
      });

      it("issue 23: a part's charge and a reopening point only into the same Workshop", async () => {
        const charge = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          visitId: made.A.visit,
          workItemId: list.A.work,
          requisitionLineId: req.A.line,
        };
        for (const wrong of [
          { branchId: made.B.branch },
          { visitId: made.B.visit },
          { workItemId: list.B.work },
          { requisitionLineId: req.B.line },
        ]) {
          await expect(prismaUnscoped.partCharge.create({ data: { ...charge, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
        const made1 = await forWorkshop(workshopA.id).partCharge.create({ data: charge });
        expect((await forWorkshop(workshopB.id).partCharge.findMany({})).map((c) => c.id)).not.toContain(made1.id);
        await prismaUnscoped.partCharge.delete({ where: { id: made1.id } });

        const reopening = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          visitId: made.A.visit,
          reason: "x",
          reopenedByStaffId: staffA.id,
          reopenedByName: "x",
          closedAt: new Date(),
        };
        for (const wrong of [{ branchId: made.B.branch }, { visitId: made.B.visit }, { reopenedByStaffId: staffB.id }]) {
          await expect(prismaUnscoped.visitReopening.create({ data: { ...reopening, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
        // Who closed a Visit, and who changed a price, are staff of its Workshop.
        await expect(
          prismaUnscoped.visit.update({
            where: { id: made.A.visit },
            data: { closedAt: new Date(), closedByStaffId: staffB.id, closedByName: "x", totalSatang: 0 },
          }),
        ).rejects.toThrow();
        await expect(
          prismaUnscoped.workItem.update({
            where: { id: list.A.work },
            data: { priceChangedByStaffId: staffB.id, priceChangedByName: "x", priceChangedAt: new Date() },
          }),
        ).rejects.toThrow();
      });

      it("issue 26: a Visit photo points only into the same Workshop", async () => {
        // Its own open Visit: a closed one refuses every photo, which would
        // hide what this test is about.
        const open = await prismaUnscoped.visit.create({
          data: {
            workshopId: workshopA.id,
            branchId: made.A.branch,
            carId: made.A.car,
            number: 1099,
            openedByStaffId: staffA.id,
            openedByName: "x",
            mileageKm: 1,
            symptom: "x",
            chargedName: "x",
          },
        });
        const photo = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          visitId: open.id,
          addedByStaffId: staffA.id,
          addedByName: "x",
          image: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
          width: 1,
          height: 1,
        };
        for (const wrong of [{ branchId: made.B.branch }, { visitId: made.B.visit }, { addedByStaffId: staffB.id }]) {
          await expect(prismaUnscoped.visitPhoto.create({ data: { ...photo, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
        const made1 = await forWorkshop(workshopA.id).visitPhoto.create({ data: photo });
        expect((await forWorkshop(workshopB.id).visitPhoto.findMany({})).map((p) => p.id)).not.toContain(made1.id);
        await prismaUnscoped.visitPhoto.delete({ where: { id: made1.id } });
        await prismaUnscoped.visit.delete({ where: { id: open.id } });
      });

      it("issue 29: an Appointment points only into the same Workshop", async () => {
        const drivers = {} as Record<"A" | "B", string>;
        for (const [key, workshopId] of [
          ["A", workshopA.id],
          ["B", workshopB.id],
        ] as const) {
          drivers[key] = (await prismaUnscoped.driver.create({ data: { workshopId, name: "ผู้ถือ ตัวอย่าง" } })).id;
        }
        const appointment = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          carId: made.A.car,
          day: new Date("2030-01-07"),
          half: "MORNING" as const,
          work: "x",
          repairTypeId: list.A.type,
          inviteeDriverId: drivers.A,
          invitedVia: "PHONE" as const,
          invitedAt: new Date(),
          createdByStaffId: staffA.id,
          createdByName: "x",
        };
        for (const wrong of [
          { branchId: made.B.branch },
          { carId: made.B.car },
          { repairTypeId: list.B.type },
          { inviteeDriverId: drivers.B },
          { createdByStaffId: staffB.id },
          { visitId: made.B.visit },
        ]) {
          await expect(prismaUnscoped.appointment.create({ data: { ...appointment, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
        const made1 = await forWorkshop(workshopA.id).appointment.create({ data: appointment });
        expect((await forWorkshop(workshopB.id).appointment.findMany({})).map((a) => a.id)).not.toContain(made1.id);
        await expect(
          forWorkshop(workshopB.id).appointment.update({ where: { id: made1.id }, data: { work: "y" } }),
        ).rejects.toThrow(TenantGuardError);
        await prismaUnscoped.appointment.delete({ where: { id: made1.id } });
        await prismaUnscoped.driver.deleteMany({ where: { id: { in: [drivers.A, drivers.B] } } });
      });

      it("issue 30: a driver's request points only into the same Workshop", async () => {
        const drivers = {} as Record<"A" | "B", string>;
        for (const [key, workshopId] of [
          ["A", workshopA.id],
          ["B", workshopB.id],
        ] as const) {
          drivers[key] = (await prismaUnscoped.driver.create({ data: { workshopId, name: "คนขับ ตัวอย่าง" } })).id;
        }
        const appointmentOf = async (workshopId: string, key: "A" | "B") =>
          (
            await prismaUnscoped.appointment.create({
              data: {
                workshopId,
                branchId: made[key].branch,
                carId: made[key].car,
                day: new Date("2030-01-07"),
                half: "MORNING",
                work: "x",
                invitedVia: "PHONE",
                invitedAt: new Date(),
                createdByStaffId: key === "A" ? staffA.id : staffB.id,
                createdByName: "x",
              },
            })
          ).id;
        const appointments = { A: await appointmentOf(workshopA.id, "A"), B: await appointmentOf(workshopB.id, "B") };
        const request = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          carId: made.A.car,
          driverId: drivers.A,
          driverName: "คนขับ ตัวอย่าง",
          day: new Date("2030-01-07"),
          half: "MORNING" as const,
          status: "CONFIRMED" as const,
          problem: "เบรกมีเสียง",
          sentAt: new Date(),
          appointmentId: appointments.A,
          answeredAt: new Date(),
          answeredByName: "x",
        };
        for (const wrong of [
          { branchId: made.B.branch },
          { carId: made.B.car },
          { driverId: drivers.B },
          { appointmentId: appointments.B },
        ]) {
          await expect(
            prismaUnscoped.appointmentRequest.create({ data: { ...request, ...wrong } }),
            JSON.stringify(wrong),
          ).rejects.toThrow();
        }
        const made1 = await forWorkshop(workshopA.id).appointmentRequest.create({ data: request });
        expect((await forWorkshop(workshopB.id).appointmentRequest.findMany({})).map((r) => r.id)).not.toContain(made1.id);
        await expect(
          forWorkshop(workshopB.id).appointmentRequest.update({ where: { id: made1.id }, data: { driverName: "y" } }),
        ).rejects.toThrow(TenantGuardError);
        await prismaUnscoped.appointmentRequest.delete({ where: { id: made1.id } });
        await prismaUnscoped.appointment.deleteMany({ where: { id: { in: [appointments.A, appointments.B] } } });
        await prismaUnscoped.driver.deleteMany({ where: { id: { in: [drivers.A, drivers.B] } } });
      });

      it("issue 61: a stock entry points only into the same Workshop", async () => {
        await prismaUnscoped.part.updateMany({ where: { id: { in: [req.A.part, req.B.part] } }, data: { counted: true } });
        const entry = {
          workshopId: workshopA.id,
          branchId: made.A.branch,
          partId: req.A.part,
          kind: "RECEIVED" as const,
          quantity: 4,
          day: new Date("2030-01-07"),
          recordedByStaffId: staffA.id,
          recordedByName: "x",
        };
        for (const wrong of [{ branchId: made.B.branch }, { partId: req.B.part }, { recordedByStaffId: staffB.id }]) {
          await expect(prismaUnscoped.stockEntry.create({ data: { ...entry, ...wrong } }), JSON.stringify(wrong)).rejects.toThrow();
        }
        const made1 = await forWorkshop(workshopA.id).stockEntry.create({ data: entry });
        expect((await forWorkshop(workshopB.id).stockEntry.findMany({})).map((r) => r.id)).not.toContain(made1.id);
        expect(await forWorkshop(workshopB.id).stockEntry.findUnique({ where: { id: made1.id } })).toBeNull();
        // An entry is never deleted, but for removing a whole test Workshop's data.
        await prismaUnscoped.$transaction([
          prismaUnscoped.$executeRaw`SELECT set_config('fleet.purging_workshop', ${workshopA.id}, true)`,
          prismaUnscoped.stockEntry.deleteMany({ where: { workshopId: workshopA.id } }),
        ]);
      });
    });
  });

  it("each Workshop sees only its own Visits and Contract Mismatches", async () => {
    const db = forWorkshop(workshopA.id);
    expect((await db.visit.findMany({})).map((v) => v.id)).toEqual([made.A.visit]);
    expect((await db.contractMismatch.findMany({})).map((m) => m.visitId)).toEqual([made.A.visit]);
    expect(await db.visit.findUnique({ where: { id: made.B.visit } })).toBeNull();
    await expect(
      db.visit.update({ where: { id: made.B.visit }, data: { symptom: "x" } }),
    ).rejects.toThrow(TenantGuardError);
  });

  it("the composite FKs reject a Visit or Contract Mismatch that points into another Workshop", async () => {
    const visit = {
      workshopId: workshopA.id,
      number: 1002,
      openedByStaffId: staffA.id,
      openedByName: "x",
      mileageKm: 1,
      symptom: "x",
      chargedName: "x",
    };
    await expect(
      prismaUnscoped.visit.create({ data: { ...visit, branchId: made.B.branch, carId: made.A.car } }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.visit.create({ data: { ...visit, branchId: made.A.branch, carId: made.B.car } }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.visit.create({
        data: { ...visit, branchId: made.A.branch, carId: made.A.car, openedByStaffId: staffB.id },
      }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.contractMismatch.create({
        data: { workshopId: workshopA.id, branchId: made.A.branch, visitId: made.B.visit, carId: made.A.car, chargedName: "x" },
      }),
    ).rejects.toThrow();
  });
});

describe("issue 16 model is scoped (Part) and pinned to its Workshop", () => {
  const parts = {} as Record<"A" | "B", string>;

  beforeAll(async () => {
    for (const [key, workshopId] of [
      ["A", workshopA.id],
      ["B", workshopB.id],
    ] as const) {
      // The SAME name in both Workshops on purpose: each list is its own.
      parts[key] = (await prismaUnscoped.part.create({ data: { workshopId, name: "ผ้าเบรกหน้า", priceSatang: 90_000 } })).id;
    }
  });

  it("each Workshop sees and changes only its own Parts List", async () => {
    const db = forWorkshop(workshopA.id);
    expect((await db.part.findMany({ where: { name: "ผ้าเบรกหน้า" } })).map((p) => p.id)).toEqual([parts.A]);
    expect(await db.part.findUnique({ where: { id: parts.B } })).toBeNull();
    await expect(db.part.update({ where: { id: parts.B }, data: { priceSatang: 1 } })).rejects.toThrow(TenantGuardError);
    expect(await db.part.updateMany({ where: { id: parts.B }, data: { priceSatang: 1 } })).toEqual({ count: 0 });
    expect((await prismaUnscoped.part.findUniqueOrThrow({ where: { id: parts.B } })).priceSatang).toBe(90_000);
  });
});
