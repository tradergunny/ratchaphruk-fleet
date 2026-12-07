import bcrypt from "bcryptjs";
import type { Actor } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import type { StaffRole } from "@/lib/generated/prisma/enums";
import { hashTabletToken, mintTabletToken } from "@/lib/tablet";

/**
 * One made-up Workshop with two Branches and someone in every role, for the
 * tests of who can see what. Each test file makes its own and removes it.
 *
 *   Branch A: clerkA, salesA, mechanicA, storekeeperA, and a paired Tablet
 *   Branch B: clerkB, mechanicB, and a paired Tablet
 *   no Branch: manager
 */

export const TEST_PIN = "4826";
export const TEST_PASSWORD = "a-test-password";

type Person = { id: string; name: string; role: StaffRole; branchId: string | null };

export type Fixture = Awaited<ReturnType<typeof createFixture>>;

export async function createFixture(run: string) {
  const workshop = await prismaUnscoped.workshop.create({ data: { name: `${run} Workshop` } });
  const workshopId = workshop.id;
  const branchA = await prismaUnscoped.branch.create({ data: { workshopId, name: "สาขา A" } });
  const branchB = await prismaUnscoped.branch.create({ data: { workshopId, name: "สาขา B" } });

  // Cost 4: these are test hashes, and bcrypt at full cost is slow in bulk.
  const pinHash = await bcrypt.hash(TEST_PIN, 4);
  const passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);

  async function person(
    key: string,
    role: StaffRole,
    branchId: string | null,
    login: "pin" | "email",
  ): Promise<Person & { email: string | null }> {
    const staff = await prismaUnscoped.staff.create({
      data: {
        workshopId,
        branchId,
        name: `${run} ${key}`,
        role,
        ...(login === "pin" ? { pinHash, pinSetAt: new Date() } : {}),
      },
    });
    const email = login === "email" ? `${run}-${key}@test.local`.toLowerCase() : null;
    if (email) {
      await prismaUnscoped.user.create({
        data: { workshopId, staffId: staff.id, email, passwordHash },
      });
    }
    return { id: staff.id, name: staff.name, role, branchId, email };
  }

  const manager = await person("manager", "MANAGER", null, "email");
  const clerkA = await person("clerkA", "CLERK", branchA.id, "email");
  const salesA = await person("salesA", "SALES", branchA.id, "email");
  const mechanicA = await person("mechanicA", "MECHANIC", branchA.id, "pin");
  const storekeeperA = await person("storekeeperA", "STOREKEEPER", branchA.id, "pin");
  const clerkB = await person("clerkB", "CLERK", branchB.id, "email");
  const mechanicB = await person("mechanicB", "MECHANIC", branchB.id, "pin");

  async function tablet(branchId: string, name: string, pairedByStaffId: string) {
    const token = mintTabletToken();
    const row = await prismaUnscoped.tablet.create({
      data: { workshopId, branchId, name, tokenHash: hashTabletToken(token), pairedByStaffId },
    });
    return { id: row.id, token, branchId };
  }
  const tabletA = await tablet(branchA.id, "ชั้น 1", clerkA.id);
  const tabletB = await tablet(branchB.id, "ชั้น 1", clerkB.id);

  /** A Visit's columns when closed straight in the database, past lib/closing.ts. */
  const closedNow = () => ({
    closedAt: new Date(),
    closedByStaffId: clerkA.id,
    closedByName: clerkA.name,
    noRepairReason: "ปิดในการทดสอบ",
  });

  const actor = (who: Person): Actor => ({ workshopId, branchId: who.branchId, role: who.role });

  async function cleanup() {
    // Signed requisitions refuse deletion; removing a whole test Workshop is
    // the one purpose allowed past that (see the migration's trigger).
    await prismaUnscoped.$transaction([
      prismaUnscoped.$executeRaw`SELECT set_config('fleet.purging_workshop', ${workshopId}, true)`,
      prismaUnscoped.partCharge.deleteMany({ where: { workshopId } }),
      prismaUnscoped.visitPhoto.deleteMany({ where: { workshopId } }),
      prismaUnscoped.requisitionLine.deleteMany({ where: { workshopId } }),
      prismaUnscoped.partsRequisition.deleteMany({ where: { workshopId } }),
      // Stock entries are never deleted either (issue 61), but for this.
      prismaUnscoped.stockEntry.deleteMany({ where: { workshopId } }),
    ]);
    await prismaUnscoped.visitReopening.deleteMany({ where: { workshopId } });
    await prismaUnscoped.appointmentRequest.deleteMany({ where: { workshopId } });
    await prismaUnscoped.appointment.deleteMany({ where: { workshopId } });
    await prismaUnscoped.part.deleteMany({ where: { workshopId } });
    await prismaUnscoped.workItem.deleteMany({ where: { workshopId } });
    await prismaUnscoped.repairType.deleteMany({ where: { workshopId } });
    await prismaUnscoped.repairGroup.deleteMany({ where: { workshopId } });
    await prismaUnscoped.contractMismatch.deleteMany({ where: { workshopId } });
    await prismaUnscoped.visit.deleteMany({ where: { workshopId } });
    await prismaUnscoped.lineLink.deleteMany({ where: { workshopId } });
    await prismaUnscoped.abandonedCarFlag.deleteMany({ where: { workshopId } });
    await prismaUnscoped.regularDriver.deleteMany({ where: { workshopId } });
    await prismaUnscoped.contractPeriod.deleteMany({ where: { workshopId } });
    await prismaUnscoped.car.deleteMany({ where: { workshopId } });
    await prismaUnscoped.driver.deleteMany({ where: { workshopId } });
    await prismaUnscoped.cooperative.deleteMany({ where: { workshopId } });
    await prismaUnscoped.tablet.deleteMany({ where: { workshopId } });
    await prismaUnscoped.user.deleteMany({ where: { workshopId } });
    await prismaUnscoped.staff.deleteMany({ where: { workshopId } });
    await prismaUnscoped.branch.deleteMany({ where: { workshopId } });
    await prismaUnscoped.workshop.delete({ where: { id: workshopId } });
  }

  return {
    workshopId,
    branchA,
    branchB,
    manager,
    clerkA,
    salesA,
    mechanicA,
    storekeeperA,
    clerkB,
    mechanicB,
    tabletA,
    tabletB,
    actor,
    closedNow,
    cleanup,
  };
}
