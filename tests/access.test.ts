import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AccessError,
  BRANCH_SCOPED_MODELS,
  forStaff,
  hiddenFor,
  isPriceKey,
  modelFields,
  POLICY,
  stripHidden,
} from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { findParts } from "@/lib/parts";
import { Prisma } from "@/lib/generated/prisma/client";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { can, ROLES } from "@/lib/permissions";
import { TenantGuardError } from "@/lib/tenant";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 12's three proofs, at the data-access layer (lib/access.ts), where
 * hiding something on screen does not count:
 *
 * 1. a role reaches only the tables it is listed for (Sales: almost none);
 * 2. staff of one Branch cannot reach another Branch's rows;
 * 3. no answer carries a price to a Mechanic, Storekeeper or Sales login.
 *
 * Two of the things the issue names do not exist yet: Visits and Parts
 * Requisitions (issues 14 and 17) and any price at all (issue 16). The rules
 * are proved here on the tables that do exist, and the two "has a fixture"
 * tests below FAIL the moment a Branch-scoped table or a price column is
 * added without its own case in this file. That is how the proof stays
 * complete as the product grows.
 */

const run = `ac-${Date.now()}`;
let f: Fixture;

type AnyDelegate = {
  count: (args?: unknown) => Promise<number>;
  findMany: (args?: unknown) => Promise<Record<string, unknown>[]>;
  findUnique: (args: unknown) => Promise<Record<string, unknown> | null>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
};
const delegate = (db: unknown, model: string) =>
  (db as Record<string, AnyDelegate>)[model[0]!.toLowerCase() + model.slice(1)]!;

const NO_PRICE_ROLES = ROLES.filter((role) => !can(role, "price.view"));

/** One Visit, Contract Mismatch and piece of work in each Branch, for rule 2. */
const rows = {
  ...{ visitA: "", visitB: "", mismatchA: "", mismatchB: "", workA: "", workB: "", part: "" },
  ...{ requisitionA: "", requisitionB: "", lineA: "", lineB: "" },
  ...{ chargeA: "", chargeB: "", reopeningA: "", reopeningB: "" },
  ...{ photoA: "", photoB: "" },
  ...{ appointmentA: "", appointmentB: "", requestA: "", requestB: "" },
  ...{ stockA: "", stockB: "" },
};

beforeAll(async () => {
  f = await createFixture(run);
  const workshopId = f.workshopId;
  rows.part = (
    await prismaUnscoped.part.create({ data: { workshopId, name: "ผ้าเบรกหน้า (ทดสอบ)", priceSatang: 90_000 } })
  ).id;
  const tyre = await prismaUnscoped.part.create({
    data: { workshopId, name: "ยางรถ EP (ทดสอบ)", priceSatang: 250_000, counted: true },
  });
  const coop = await prismaUnscoped.cooperative.create({ data: { workshopId, name: `${run} สหกรณ์` } });
  for (const [key, branchId, clerkId, number] of [
    ["A", f.branchA.id, f.clerkA.id, 1001],
    ["B", f.branchB.id, f.clerkB.id, 1002],
  ] as const) {
    const car = await prismaUnscoped.car.create({
      data: { workshopId, plate: `9ทจ${number}`, cooperativeId: coop.id },
    });
    const visit = await prismaUnscoped.visit.create({
      data: {
        workshopId,
        branchId,
        carId: car.id,
        number,
        openedByStaffId: clerkId,
        openedByName: "x",
        mileageKm: 1,
        symptom: "x",
        chargedName: "x",
      },
    });
    const mismatch = await prismaUnscoped.contractMismatch.create({
      data: { workshopId, branchId, visitId: visit.id, carId: car.id, chargedName: "x" },
    });
    const work = await prismaUnscoped.workItem.create({
      data: { workshopId, branchId, visitId: visit.id, title: "x", addedByStaffId: clerkId, addedByName: "x" },
    });
    rows[`visit${key}`] = visit.id;
    rows[`mismatch${key}`] = mismatch.id;
    rows[`work${key}`] = work.id;
    const requisition = await prismaUnscoped.partsRequisition.create({
      data: { workshopId, branchId, requestedByStaffId: clerkId, requestedByName: "x" },
    });
    const line = await prismaUnscoped.requisitionLine.create({
      data: { workshopId, branchId, requisitionId: requisition.id, name: "x", quantity: 1, position: 0 },
    });
    rows[`requisition${key}`] = requisition.id;
    rows[`line${key}`] = line.id;
    const charge = await prismaUnscoped.partCharge.create({
      data: { workshopId, branchId, visitId: visit.id, workItemId: work.id, requisitionLineId: line.id },
    });
    const reopening = await prismaUnscoped.visitReopening.create({
      data: {
        workshopId,
        branchId,
        visitId: visit.id,
        reason: "x",
        reopenedByStaffId: f.manager.id,
        reopenedByName: "x",
        closedAt: new Date(),
      },
    });
    rows[`charge${key}`] = charge.id;
    rows[`reopening${key}`] = reopening.id;
    const photo = await prismaUnscoped.visitPhoto.create({
      data: {
        workshopId,
        branchId,
        visitId: visit.id,
        addedByStaffId: clerkId,
        addedByName: "x",
        image: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        width: 1,
        height: 1,
      },
    });
    rows[`photo${key}`] = photo.id;
    const appointment = await prismaUnscoped.appointment.create({
      data: {
        workshopId,
        branchId,
        carId: car.id,
        day: new Date("2030-01-07"),
        half: "MORNING",
        work: "x",
        invitedVia: "PHONE",
        invitedAt: new Date(),
        createdByStaffId: clerkId,
        createdByName: "x",
      },
    });
    rows[`appointment${key}`] = appointment.id;
    const driver = await prismaUnscoped.driver.create({ data: { workshopId, name: "คนขับ ทดสอบ" } });
    const request = await prismaUnscoped.appointmentRequest.create({
      data: {
        workshopId,
        branchId,
        carId: car.id,
        driverId: driver.id,
        driverName: "คนขับ ทดสอบ",
        day: new Date("2030-01-08"),
        half: "AFTERNOON",
        status: "PENDING",
        problem: "เบรกมีเสียง",
        sentAt: new Date(),
      },
    });
    rows[`request${key}`] = request.id;
    const stock = await prismaUnscoped.stockEntry.create({
      data: {
        workshopId,
        branchId,
        partId: tyre.id,
        kind: "OPENING",
        quantity: 10,
        day: new Date("2030-01-07"),
        recordedByStaffId: f.manager.id,
        recordedByName: "x",
      },
    });
    rows[`stock${key}`] = stock.id;
  }
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("every table is classified", () => {
  it("POLICY names exactly the models in the schema", () => {
    expect(Object.keys(POLICY).sort()).toEqual(Object.values(Prisma.ModelName).sort());
  });

  it("the client's data model is readable (the guard refuses everything without it)", () => {
    const fields = modelFields();
    expect(Object.keys(fields).sort()).toEqual(Object.values(Prisma.ModelName).sort());
    expect(fields.Tablet!.find((field) => field.name === "branch")).toMatchObject({
      kind: "object",
      type: "Branch",
    });
  });

  it("a client cannot be made for a role and Branch that do not fit", () => {
    expect(() => forStaff({ workshopId: f.workshopId, branchId: null, role: "CLERK" })).toThrow(
      AccessError,
    );
    expect(() =>
      forStaff({ workshopId: f.workshopId, branchId: f.branchA.id, role: "MANAGER" }),
    ).toThrow(AccessError);
    expect(() =>
      forStaff({ workshopId: f.workshopId, branchId: null, role: "OWNER" as StaffRole }),
    ).toThrow(AccessError);
  });
});

describe("rule 1: a role reaches only its own tables", () => {
  const people = () =>
    ({
      MANAGER: f.manager,
      CLERK: f.clerkA,
      MECHANIC: f.mechanicA,
      STOREKEEPER: f.storekeeperA,
      SALES: f.salesA,
    }) as const;

  it("reads and writes follow POLICY for every role and every table", async () => {
    const policies = POLICY as Record<string, { read: readonly string[]; write: readonly string[] }>;
    for (const role of ROLES) {
      const db = forStaff(f.actor(people()[role]));
      for (const [model, policy] of Object.entries(policies)) {
        const read = delegate(db, model).count();
        if (policy.read.includes(role)) {
          await expect(read, `${role} reads ${model}`).resolves.toBeTypeOf("number");
        } else {
          await expect(read, `${role} reads ${model}`).rejects.toThrow(AccessError);
        }
        // A write that matches no row: allowed roles change nothing, the
        // rest are refused before the database is asked.
        const write = delegate(db, model).deleteMany({ where: { id: "no-such-row" } });
        if (policy.write.includes(role)) {
          await expect(write, `${role} writes ${model}`).resolves.toEqual({ count: 0 });
        } else {
          await expect(write, `${role} writes ${model}`).rejects.toThrow(AccessError);
        }
      }
    }
  });

  it("Sales sees nothing but the Workshop's name and their own Branch", async () => {
    const db = forStaff(f.actor(f.salesA));
    expect((await db.branch.findMany({})).map((b) => b.id)).toEqual([f.branchA.id]);
    await expect(db.staff.findMany({})).rejects.toThrow(AccessError);
    await expect(db.user.findMany({})).rejects.toThrow(AccessError);
    await expect(db.tablet.findMany({})).rejects.toThrow(AccessError);
    await expect(db.branch.update({ where: { id: f.branchA.id }, data: { name: "x" } })).rejects.toThrow(
      AccessError,
    );
  });

  it("only a Manager manages Branches and staff; a Clerk is refused by the data layer", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    await expect(
      clerk.branch.create({ data: { workshopId: f.workshopId, name: `${run} rogue` } }),
    ).rejects.toThrow(AccessError);
    await expect(
      clerk.staff.update({ where: { id: f.mechanicA.id }, data: { pinHash: "x" } }),
    ).rejects.toThrow(AccessError);
    await expect(clerk.user.findMany({})).rejects.toThrow(AccessError);

    const manager = forStaff(f.actor(f.manager));
    expect(await manager.staff.count({})).toBe(7);
    expect((await manager.branch.findMany({})).length).toBe(2);
  });

  it("an operation the guard does not know is refused", async () => {
    const db = forStaff(f.actor(f.manager)) as unknown as {
      branch: { findRaw: (args: unknown) => Promise<unknown> };
    };
    await expect(db.branch.findRaw({})).rejects.toThrow();
  });

  it("this guard refuses before the tenant guard is asked", async () => {
    // Both would refuse a Manager deleting Workshops. Which error comes back
    // shows which ran first, and lib/access.ts relies on being first.
    await expect(forStaff(f.actor(f.manager)).workshop.deleteMany({})).rejects.toThrow(AccessError);
  });
});

describe("cars and their people (issue 13)", () => {
  it("are Workshop-wide: not Branch-scoped", () => {
    for (const model of ["Car", "Cooperative", "Driver", "ContractPeriod", "RegularDriver"]) {
      expect(BRANCH_SCOPED_MODELS, model).not.toContain(model);
    }
  });

  it("everyone sees a car and its Cooperative; only the counter and Sales see the people", () => {
    const readers = (model: keyof typeof POLICY) => [...POLICY[model].read].sort();
    expect(readers("Car")).toEqual([...ROLES].sort());
    expect(readers("Cooperative")).toEqual([...ROLES].sort());
    for (const model of ["Driver", "ContractPeriod", "RegularDriver"] as const) {
      expect(readers(model), model).toEqual(["CLERK", "MANAGER", "SALES"]);
      expect([...POLICY[model].write].sort(), model).toEqual(["CLERK", "MANAGER"]);
    }
    expect([...POLICY.Car.write].sort()).toEqual(["CLERK", "MANAGER"]);
    expect(POLICY.Cooperative.write).toEqual(["MANAGER"]);
  });

  it("a Mechanic or Storekeeper cannot reach the people through the car", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      const db = forStaff(f.actor(who));
      const refused = [
        db.car.findMany({ include: { contractPeriods: true } }),
        db.car.findMany({ select: { regularDrivers: { select: { driver: true } } } }),
        db.car.findMany({ select: { _count: true } }),
        db.car.findMany({ where: { contractPeriods: { some: { endsOn: null } } } }),
        db.cooperative.findMany({ include: { workshop: { include: { drivers: true } } } }),
      ];
      for (const [index, attempt] of refused.entries()) {
        await expect(attempt, `${who.role} attempt ${index}`).rejects.toThrow(AccessError);
      }
      await expect(db.car.findMany({ include: { cooperative: true } })).resolves.toBeInstanceOf(Array);
    }
  });
});

describe("a person's LINE linked to a car (issue 28)", () => {
  it("follows the car's people: Workshop-wide, and only the counter and Sales read or write it", () => {
    expect(BRANCH_SCOPED_MODELS).not.toContain("LineLink");
    expect([...POLICY.LineLink.read].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
    expect([...POLICY.LineLink.write].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
  });

  it("a Mechanic or Storekeeper cannot reach it through the car", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      const db = forStaff(f.actor(who));
      await expect(db.car.findMany({ include: { lineLinks: true } })).rejects.toThrow(AccessError);
      await expect(db.car.findMany({ where: { lineLinks: { some: {} } } })).rejects.toThrow(AccessError);
    }
  });

  it("the LINE user a link holds is a secret, like a token hash", () => {
    for (const role of ROLES) {
      expect(hiddenFor(role)("lineUserId"), role).toBe(true);
      expect(hiddenFor(role)("tokenHash"), role).toBe(true);
    }
  });
});

describe("a car a driver seems to have left (issue 33)", () => {
  it("is Workshop-wide like the car; only the counter reads or writes a flag", () => {
    expect(BRANCH_SCOPED_MODELS).not.toContain("AbandonedCarFlag");
    expect([...POLICY.AbandonedCarFlag.read].sort()).toEqual(["CLERK", "MANAGER"]);
    expect([...POLICY.AbandonedCarFlag.write].sort()).toEqual(["CLERK", "MANAGER"]);
  });

  it("carries no price", () => {
    const fields = modelFields().AbandonedCarFlag!.map((field) => field.name);
    expect(fields.filter(isPriceKey)).toEqual([]);
  });

  it("a Mechanic, Storekeeper or Sales cannot read one, even through the car", async () => {
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      const db = forStaff(f.actor(who));
      await expect(db.abandonedCarFlag.findMany({}), who.role).rejects.toThrow(AccessError);
      await expect(db.car.findMany({ include: { abandonedFlags: true } }), who.role).rejects.toThrow(AccessError);
      await expect(db.car.findMany({ where: { abandonedFlags: { some: {} } } }), who.role).rejects.toThrow(AccessError);
    }
  });
});

describe("Appointments (issue 29)", () => {
  it("belong to a Branch; Sales and the counter read and write them, and nobody else", () => {
    expect(BRANCH_SCOPED_MODELS).toContain("Appointment");
    expect([...POLICY.Appointment.read].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
    expect([...POLICY.Appointment.write].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
  });

  it("carry no price, so Sales reads all of one", async () => {
    const fields = modelFields().Appointment!.map((field) => field.name);
    expect(fields.filter(isPriceKey)).toEqual([]);
  });

  it("a Mechanic or Storekeeper cannot read one, even through the car", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      const db = forStaff(f.actor(who));
      await expect(db.appointment.findMany({})).rejects.toThrow(AccessError);
      await expect(db.car.findMany({ include: { appointments: true } })).rejects.toThrow(AccessError);
    }
  });
});

describe("a driver's own requests from LINE (issue 30)", () => {
  it("belong to the Branch the driver picked; its Sales and Clerk and the Manager read and answer them", () => {
    expect(BRANCH_SCOPED_MODELS).toContain("AppointmentRequest");
    expect([...POLICY.AppointmentRequest.read].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
    expect([...POLICY.AppointmentRequest.write].sort()).toEqual(["CLERK", "MANAGER", "SALES"]);
  });

  it("carry no price", () => {
    const fields = modelFields().AppointmentRequest!.map((field) => field.name);
    expect(fields.filter(isPriceKey)).toEqual([]);
  });

  it("a Mechanic or Storekeeper cannot read one, even through the car", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      const db = forStaff(f.actor(who));
      await expect(db.appointmentRequest.findMany({})).rejects.toThrow(AccessError);
      await expect(db.car.findMany({ include: { appointmentRequests: true } })).rejects.toThrow(AccessError);
    }
  });
});

describe("stock of a counted part coming in (issue 61)", () => {
  it("belongs to a Branch; its Storekeeper and the Manager record it, the counter reads it", () => {
    expect(BRANCH_SCOPED_MODELS).toContain("StockEntry");
    expect([...POLICY.StockEntry.read].sort()).toEqual(["CLERK", "MANAGER", "STOREKEEPER"]);
    expect([...POLICY.StockEntry.write].sort()).toEqual(["MANAGER", "STOREKEEPER"]);
  });

  it("carries no price", () => {
    const fields = modelFields().StockEntry!.map((field) => field.name);
    expect(fields.filter(isPriceKey)).toEqual([]);
  });

  it("a Mechanic or Sales cannot read it, even through the part", async () => {
    for (const who of [f.mechanicA, f.salesA]) {
      const db = forStaff(f.actor(who));
      await expect(db.stockEntry.findMany({})).rejects.toThrow(AccessError);
    }
    await expect(forStaff(f.actor(f.mechanicA)).part.findMany({ include: { stockEntries: true } })).rejects.toThrow(
      AccessError,
    );
  });
});

describe("the Repair Type list and the work on a Visit (issue 15)", () => {
  it("the list is Workshop-wide: everyone reads it, only a Manager changes it", () => {
    for (const model of ["RepairGroup", "RepairType"] as const) {
      expect(BRANCH_SCOPED_MODELS, model).not.toContain(model);
      expect([...POLICY[model].read].sort(), model).toEqual([...ROLES].sort());
      expect(POLICY[model].write, model).toEqual(["MANAGER"]);
    }
  });

  it("work belongs to a Branch; the Mechanic and the counter record it, Sales never sees it", () => {
    expect(BRANCH_SCOPED_MODELS).toContain("WorkItem");
    expect([...POLICY.WorkItem.write].sort()).toEqual(["CLERK", "MANAGER", "MECHANIC"]);
    expect(POLICY.WorkItem.read).not.toContain("SALES");
  });
});

describe("rule 2: staff of one Branch cannot reach another Branch's rows", () => {
  /**
   * One case per Branch-scoped table: a row in Branch A, a row in Branch B,
   * and a role of Branch A that may read the table at all (null: only a
   * Manager may, so there is nobody to leak to).
   */
  const cases = (): Record<string, { inA: string; inB: string; reader: Fixture["clerkA"] | null }> => ({
    Branch: { inA: f.branchA.id, inB: f.branchB.id, reader: f.mechanicA },
    Staff: { inA: f.mechanicA.id, inB: f.mechanicB.id, reader: null },
    Tablet: { inA: f.tabletA.id, inB: f.tabletB.id, reader: f.clerkA },
    Visit: { inA: rows.visitA, inB: rows.visitB, reader: f.mechanicA },
    ContractMismatch: { inA: rows.mismatchA, inB: rows.mismatchB, reader: null },
    WorkItem: { inA: rows.workA, inB: rows.workB, reader: f.mechanicA },
    PartsRequisition: { inA: rows.requisitionA, inB: rows.requisitionB, reader: f.storekeeperA },
    RequisitionLine: { inA: rows.lineA, inB: rows.lineB, reader: f.storekeeperA },
    PartCharge: { inA: rows.chargeA, inB: rows.chargeB, reader: f.clerkA },
    VisitReopening: { inA: rows.reopeningA, inB: rows.reopeningB, reader: f.clerkA },
    VisitPhoto: { inA: rows.photoA, inB: rows.photoB, reader: f.mechanicA },
    Appointment: { inA: rows.appointmentA, inB: rows.appointmentB, reader: f.salesA },
    AppointmentRequest: { inA: rows.requestA, inB: rows.requestB, reader: f.salesA },
    StockEntry: { inA: rows.stockA, inB: rows.stockB, reader: f.storekeeperA },
  });

  it("every Branch-scoped table has a case here", () => {
    expect(BRANCH_SCOPED_MODELS.filter((model) => !(model in cases()))).toEqual([]);
  });

  it("another Branch's row is not listed, not found, not counted", async () => {
    for (const [model, { inA, inB, reader }] of Object.entries(cases())) {
      if (!reader) {
        const policy = (POLICY as Record<string, { read: readonly string[] }>)[model]!;
        expect(policy.read, `${model} is Manager-only`).toEqual(["MANAGER"]);
        continue;
      }
      const table = delegate(forStaff(f.actor(reader)), model);
      const listed = (await table.findMany({})).map((row) => row.id);
      expect(listed, `${model} list`).toContain(inA);
      expect(listed, `${model} list`).not.toContain(inB);
      expect(await table.findUnique({ where: { id: inB } }), `${model} by id`).toBeNull();
      expect(await table.findUnique({ where: { id: inA } }), `${model} own`).not.toBeNull();
      expect(await table.count({ where: { id: inB } }), `${model} count`).toBe(0);
      expect(await table.findMany({ where: { id: { in: [inA, inB] } } })).toHaveLength(1);
    }
  });

  it("a Manager reaches every Branch", async () => {
    for (const [model, { inA, inB }] of Object.entries(cases())) {
      const listed = (await delegate(forStaff(f.actor(f.manager)), model).findMany({})).map(
        (row) => row.id,
      );
      expect(listed, model).toEqual(expect.arrayContaining([inA, inB]));
    }
  });

  it("writes cannot cross Branches either", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    await expect(
      clerk.tablet.update({ where: { id: f.tabletB.id }, data: { name: "hijacked" } }),
    ).rejects.toThrow(TenantGuardError);
    expect(
      await clerk.tablet.updateMany({ where: { id: f.tabletB.id }, data: { name: "hijacked" } }),
    ).toEqual({ count: 0 });
    expect(await clerk.tablet.deleteMany({ where: { id: f.tabletB.id } })).toEqual({ count: 0 });
    const untouched = await prismaUnscoped.tablet.findUnique({ where: { id: f.tabletB.id } });
    expect(untouched?.name).toBe("ชั้น 1");

    // A new row cannot be placed in another Branch, or moved to one.
    const row = {
      workshopId: f.workshopId,
      name: "x",
      tokenHash: `${run}-t1`,
      pairedByStaffId: f.clerkA.id,
    };
    await expect(clerk.tablet.create({ data: { ...row, branchId: f.branchB.id } })).rejects.toThrow(
      AccessError,
    );
    await expect(
      clerk.tablet.update({ where: { id: f.tabletA.id }, data: { branchId: f.branchB.id } }),
    ).rejects.toThrow(AccessError);
    // Without a Branch named, it lands in the person's own.
    const created = await clerk.tablet.create({ data: row as never });
    expect(created.branchId).toBe(f.branchA.id);
    await prismaUnscoped.tablet.delete({ where: { id: created.id } });
  });

  it("no back door through a relation: include, select, _count, where, orderBy, nested writes", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    const refused = [
      // The Workshop holds every Branch's rows: not through it.
      clerk.workshop.findMany({ include: { branches: true } }),
      clerk.workshop.findMany({ select: { tablets: { select: { id: true } } } }),
      clerk.workshop.findMany({ select: { _count: { select: { tablets: true } } } }),
      clerk.workshop.findMany({ include: { _count: true } }),
      clerk.workshop.findMany({ where: { tablets: { some: { branchId: f.branchB.id } } } }),
      clerk.workshop.findMany({ where: { OR: [{ branches: { some: { name: "สาขา B" } } }] } }),
      // Nor from one Branch-scoped row to another.
      clerk.tablet.findMany({ include: { branch: true } }),
      clerk.tablet.findMany({ where: { branch: { is: { name: "สาขา B" } } } }),
      clerk.tablet.findMany({ orderBy: { branch: { name: "asc" } } }),
      // Staff is not a Clerk's to read, whichever way it is reached.
      clerk.tablet.findMany({ include: { pairedBy: true } }),
      clerk.branch.findMany({ select: { _count: { select: { staff: true } } } }),
      // And no writing through a relation.
      clerk.tablet.create({
        data: {
          name: "x",
          tokenHash: `${run}-t2`,
          workshop: { connect: { id: f.workshopId } },
          branch: { connect: { id: f.branchB.id } },
          pairedBy: { connect: { id: f.clerkA.id } },
        } as never,
      }),
    ];
    for (const [index, attempt] of refused.entries()) {
      await expect(attempt, `attempt ${index}`).rejects.toThrow(AccessError);
    }
    expect(await prismaUnscoped.tablet.count({ where: { tokenHash: `${run}-t2` } })).toBe(0);
  });
});

describe("rule 3: no answer carries a price to a Mechanic, Storekeeper or Sales login", () => {
  it("the roles that never see a price are exactly these three", () => {
    expect([...NO_PRICE_ROLES].sort()).toEqual(["MECHANIC", "SALES", "STOREKEEPER"]);
  });

  /**
   * One case per table that holds a price: how to read its rows as a given
   * role, every way a screen does. A role that may not read the table at all
   * must be refused instead.
   */
  const as = (role: StaffRole) =>
    forStaff(f.actor({ MECHANIC: f.mechanicA, STOREKEEPER: f.storekeeperA, SALES: f.salesA }[role as "SALES"]));
  const readable = async (model: keyof typeof POLICY, role: StaffRole, read: () => Promise<unknown>) => {
    if ((POLICY[model].read as readonly StaffRole[]).includes(role)) return read();
    await expect(read(), `${model} as ${role}`).rejects.toThrow(AccessError);
    return null;
  };
  const priced: Record<string, (role: StaffRole) => Promise<unknown>> = {
    // Issue 16: the Parts List, as its search and as raw rows.
    Part: (role) =>
      readable("Part", role, async () => [
        await findParts(as(role), ""),
        await as(role).part.findMany({}),
        await as(role).part.findUnique({ where: { id: rows.part } }),
      ]),
    // Issue 23: a Repair Type's suggested price, a piece of work's price and
    // its change, a Visit's total, a part's fixed price, and a reopening.
    RepairType: (role) => readable("RepairType", role, () => as(role).repairType.findMany({})),
    WorkItem: (role) =>
      readable("WorkItem", role, async () => [
        await as(role).workItem.findMany({ include: { repairType: true } }),
        await as(role).workItem.findUnique({ where: { id: rows.workA } }),
      ]),
    Visit: (role) =>
      readable("Visit", role, async () => [
        await as(role).visit.findMany({}),
        await as(role).visit.findUnique({ where: { id: rows.visitA } }),
      ]),
    PartCharge: (role) => readable("PartCharge", role, () => as(role).partCharge.findMany({})),
    VisitReopening: (role) => readable("VisitReopening", role, () => as(role).visitReopening.findMany({})),
  };

  it("the Parts List gives a Mechanic or Storekeeper names only; the counter sees prices", async () => {
    for (const who of [f.mechanicA, f.storekeeperA]) {
      const found = await findParts(forStaff(f.actor(who)), "ผ้าเบรก");
      expect(found, who.role).toEqual([{ id: rows.part, name: "ผ้าเบรกหน้า (ทดสอบ)", counted: false }]);
      // Nor can the price be found out by sorting or filtering on it.
      await expect(forStaff(f.actor(who)).part.findMany({ orderBy: { priceSatang: "asc" } })).rejects.toThrow(AccessError);
      await expect(forStaff(f.actor(who)).part.count({ where: { priceSatang: { gt: 0 } } })).rejects.toThrow(AccessError);
    }
    await expect(findParts(forStaff(f.actor(f.salesA)), "")).rejects.toThrow(AccessError);
    for (const who of [f.clerkA, f.manager]) {
      expect(await findParts(forStaff(f.actor(who)), "ผ้าเบรก"), who.role).toEqual([
        { id: rows.part, name: "ผ้าเบรกหน้า (ทดสอบ)", priceSatang: 90_000, counted: false },
      ]);
    }
  });

  it("every table with a price column has a case here", () => {
    const withPrices = Object.entries(modelFields())
      .filter(([, fields]) => fields.some((field) => isPriceKey(field.name)))
      .map(([model]) => model);
    expect(withPrices.filter((model) => !(model in priced))).toEqual([]);
  });

  /** Named after a price but holding none: who changed a price, and when. */
  const NOT_MONEY = ["WorkItem.priceChangedByStaffId", "WorkItem.priceChangedByName", "WorkItem.priceChangedAt"];

  it("every money column is named ...Satang, which is what the rule keys on", () => {
    const suspicious = Object.entries(modelFields()).flatMap(([model, fields]) =>
      fields
        .filter(
          (field) =>
            field.kind === "scalar" &&
            /price|cost|amount|total|fee|baht|discount|paid/i.test(field.name) &&
            !isPriceKey(field.name) &&
            !NOT_MONEY.includes(`${model}.${field.name}`),
        )
        .map((field) => `${model}.${field.name}`),
    );
    expect(suspicious).toEqual([]);
  });

  it("rows read by a role without prices contain none, at any depth", async () => {
    for (const [model, read] of Object.entries(priced)) {
      for (const role of NO_PRICE_ROLES) {
        const text = JSON.stringify(await read(role));
        expect(text, `${model} as ${role}`).not.toMatch(/Satang/);
      }
    }
  });

  it("strips every ...Satang field from an answer, however it is nested", () => {
    const answer = () => ({
      id: "v1",
      openedAt: new Date("2026-11-20T02:30:00Z"),
      totalSatang: 250_000,
      lines: [
        { title: "เปลี่ยนโช้ค", priceSatang: 180_000, suggestedPriceSatang: 200_000 },
        { title: "น้ำมันเครื่อง", priceSatang: 70_000, parts: [{ name: "ไส้กรอง", unitPriceSatang: 9_000, quantity: 1 }] },
      ],
      _sum: { priceSatang: 250_000, quantity: 3 },
      _avg: { priceSatang: 125_000 },
    });

    for (const role of NO_PRICE_ROLES) {
      const stripped = stripHidden(answer(), hiddenFor(role));
      expect(JSON.stringify(stripped), role).not.toMatch(/Satang|250000|180000|70000|9000/);
      // Everything that is not a price is still there, dates included.
      expect(stripped).toMatchObject({
        id: "v1",
        lines: [{ title: "เปลี่ยนโช้ค" }, { title: "น้ำมันเครื่อง", parts: [{ name: "ไส้กรอง", quantity: 1 }] }],
        _sum: { quantity: 3 },
      });
      expect(stripped.openedAt).toBeInstanceOf(Date);
    }
    for (const role of ["MANAGER", "CLERK"] as const) {
      expect(stripHidden(answer(), hiddenFor(role)), role).toEqual(answer());
    }
  });

  it("a price cannot steer a query: no filtering, sorting, grouping or paging by one", async () => {
    // No table has a price yet, so these name a column that does not exist.
    // What matters is who refuses: for a role without prices it is the
    // guard, before the database is asked. A Clerk's query goes through to
    // Prisma, which then rejects the unknown column on its own.
    const attempts = (db: ReturnType<typeof forStaff>) => [
      db.branch.findMany({ where: { priceSatang: { gt: 100 } } as never }),
      db.branch.findMany({ where: { AND: [{ NOT: { priceSatang: 5 } }] } as never }),
      db.branch.findMany({ orderBy: { priceSatang: "desc" } as never }),
      db.branch.findMany({ orderBy: [{ name: "asc" }, { priceSatang: "desc" }] as never }),
      db.branch.findMany({ distinct: ["priceSatang"] as never }),
      db.branch.findMany({ cursor: { priceSatang: 1 } as never }),
      db.branch.groupBy({ by: ["priceSatang"] } as never),
      db.branch.groupBy({ by: ["name"], having: { priceSatang: { _sum: { gt: 1 } } } } as never),
    ];
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      for (const [index, attempt] of attempts(forStaff(f.actor(who))).entries()) {
        await expect(attempt, `${who.role} attempt ${index}`).rejects.toThrow(AccessError);
      }
    }
    for (const [index, attempt] of attempts(forStaff(f.actor(f.clerkA))).entries()) {
      const error = await attempt.then(
        () => null,
        (reason: unknown) => reason,
      );
      expect(error, `Clerk attempt ${index}`).not.toBeNull();
      expect(error, `Clerk attempt ${index}`).not.toBeInstanceOf(AccessError);
    }
  });

  it("a value that merely looks like a price column's name is not mistaken for one", async () => {
    const db = forStaff(f.actor(f.mechanicA));
    await expect(db.branch.findMany({ where: { name: "priceSatang" } })).resolves.toEqual([]);
    await expect(
      db.branch.findMany({ where: { name: { in: ["totalSatang"] } } }),
    ).resolves.toEqual([]);
  });
});

describe("secrets never leave the database through a person's client", () => {
  it("PIN, password and tablet-token hashes are removed for everyone, Managers included", async () => {
    const manager = forStaff(f.actor(f.manager));
    const staff = await manager.staff.findMany({ include: { user: true, pairedTablets: true } });
    const text = JSON.stringify([
      staff,
      await manager.staff.findUnique({ where: { id: f.mechanicA.id }, select: { pinHash: true, name: true } }),
      await manager.user.findMany({}),
      await manager.tablet.findMany({}),
      await forStaff(f.actor(f.clerkA)).tablet.findMany({}),
    ]);
    expect(text).not.toMatch(/pinHash|passwordHash|tokenHash|\$2[aby]\$/);
    // What screens need instead is there.
    expect(staff.find((s) => s.id === f.mechanicA.id)?.pinSetAt).toBeInstanceOf(Date);
  });

  it("a secret cannot steer a query either", async () => {
    const manager = forStaff(f.actor(f.manager));
    await expect(
      manager.staff.findMany({ where: { pinHash: { startsWith: "$2" } } }),
    ).rejects.toThrow(AccessError);
    await expect(manager.user.findMany({ orderBy: { passwordHash: "asc" } })).rejects.toThrow(
      AccessError,
    );
    await expect(
      manager.tablet.findUnique({ where: { tokenHash: "anything" } }),
    ).rejects.toThrow(AccessError);
  });
});
