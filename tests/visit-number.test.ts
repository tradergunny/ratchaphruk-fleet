import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prismaUnscoped } from "@/lib/db";
import { forWorkshop } from "@/lib/tenant";
import { allocateVisitNumber } from "@/lib/visit-number";

const run = `vn-${Date.now()}`;

let workshop: { id: string };
let other: { id: string };

beforeAll(async () => {
  workshop = await prismaUnscoped.workshop.create({ data: { name: `${run} Workshop` } });
  other = await prismaUnscoped.workshop.create({ data: { name: `${run} Other` } });
});

afterAll(async () => {
  await prismaUnscoped.workshop.deleteMany({ where: { id: { in: [workshop.id, other.id] } } });
  await prismaUnscoped.$disconnect();
});

describe("allocateVisitNumber", () => {
  it("starts at 1001 and counts up per Workshop", async () => {
    const db = forWorkshop(workshop.id);
    expect(await allocateVisitNumber(db, workshop.id)).toBe(1001);
    expect(await allocateVisitNumber(db, workshop.id)).toBe(1002);
    // Another Workshop numbers on its own.
    expect(await allocateVisitNumber(forWorkshop(other.id), other.id)).toBe(1001);
  });

  it("parallel allocations never collide", async () => {
    const db = forWorkshop(workshop.id);
    const numbers = await Promise.all(
      Array.from({ length: 8 }, () => allocateVisitNumber(db, workshop.id)),
    );
    expect(new Set(numbers).size).toBe(8);
    const after = await prismaUnscoped.workshop.findUniqueOrThrow({
      where: { id: workshop.id },
      select: { visitSeq: true },
    });
    // 2 sequential + 8 parallel allocations from the 1000 start.
    expect(after.visitSeq).toBe(1010);
  });

  it("rolls back with the surrounding transaction, so numbers stay gap-free", async () => {
    const db = forWorkshop(workshop.id);
    await expect(
      db.$transaction(async (tx) => {
        await allocateVisitNumber(tx, workshop.id);
        throw new Error("abort opening the Visit");
      }),
    ).rejects.toThrow("abort opening the Visit");
    expect(await allocateVisitNumber(db, workshop.id)).toBe(1011);
  });

  it("cannot take a number from another Workshop's counter", async () => {
    await expect(allocateVisitNumber(forWorkshop(workshop.id), other.id)).rejects.toThrow();
    const untouched = await prismaUnscoped.workshop.findUniqueOrThrow({
      where: { id: other.id },
      select: { visitSeq: true },
    });
    expect(untouched.visitSeq).toBe(1001);
  });
});
