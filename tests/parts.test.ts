import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { createPart, findParts, updatePart } from "@/lib/parts";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 16: the Parts List. Who sees prices is proved in
 * tests/access.test.ts (rule 3); this file covers finding and changing
 * parts. Every part here is made up.
 */

const run = `pt-${Date.now()}`;
let f: Fixture;

const manager = () => forStaff(f.actor(f.manager));

beforeAll(async () => {
  f = await createFixture(run);
  for (const [name, price] of [
    ["ผ้าเบรกหน้า", "900"],
    ["ผ้าเบรกหลัง", "750"],
    ["น้ำมันเบรก DOT4", "180"],
    ["กรองอากาศ", "280"],
  ]) {
    const created = await createPart(manager(), f.workshopId, { name: name!, price: price! });
    if (!created.ok) throw new Error(created.error);
  }
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("typing a few letters finds a part by name, in Thai", () => {
  it("finds every part whose name contains it, names that start with it first", async () => {
    const found = await findParts(forStaff(f.actor(f.clerkA)), " เบรก ");
    expect(found.map((part) => part.name)).toEqual(["น้ำมันเบรก DOT4", "ผ้าเบรกหน้า", "ผ้าเบรกหลัง"]);
    const starts = await findParts(forStaff(f.actor(f.clerkA)), "ผ้า");
    expect(starts.map((part) => part.name)).toEqual(["ผ้าเบรกหน้า", "ผ้าเบรกหลัง"]);
  });

  it("never pushes a name that starts with the search off the list", async () => {
    for (let i = 0; i < 51; i++) {
      const made = await createPart(manager(), f.workshopId, { name: `ชุดซ่อม สลัก ${String(i).padStart(2, "0")}`, price: "1" });
      if (!made.ok) throw new Error(made.error);
    }
    const made = await createPart(manager(), f.workshopId, { name: "สลัก", price: "1" });
    if (!made.ok) throw new Error(made.error);
    const found = await findParts(manager(), "สลัก");
    expect(found).toHaveLength(50);
    expect(found[0]!.name).toBe("สลัก");
    await prismaUnscoped.part.deleteMany({ where: { workshopId: f.workshopId, name: { contains: "สลัก" } } });
  });

  it("ignores case in Latin letters, and lists everything when nothing is typed", async () => {
    expect((await findParts(forStaff(f.actor(f.mechanicA)), "dot")).map((part) => part.name)).toEqual([
      "น้ำมันเบรก DOT4",
    ]);
    expect(await findParts(forStaff(f.actor(f.mechanicA)), "")).toHaveLength(4);
  });

  it("is one list for the whole Workshop: both Branches see the same parts", async () => {
    const a = await findParts(forStaff(f.actor(f.mechanicA)), "");
    const b = await findParts(forStaff(f.actor(f.mechanicB)), "");
    expect(b).toEqual(a);
  });
});

describe("a Manager adds a part and changes its name or price", () => {
  it("stores the price in satang", async () => {
    const created = await createPart(manager(), f.workshopId, { name: "หลอดไฟ H4", price: "1,250.50" });
    if (!created.ok) throw new Error(created.error);
    expect((await prismaUnscoped.part.findUniqueOrThrow({ where: { id: created.id } })).priceSatang).toBe(125_050);
  });

  it("changes the name and the price", async () => {
    const created = await createPart(manager(), f.workshopId, { name: "ใบปัดน้ำฝน", price: "200" });
    if (!created.ok) throw new Error(created.error);
    expect(await updatePart(manager(), created.id, { name: "ใบปัดน้ำฝน (คู่)", price: "220" })).toEqual({ ok: true });
    expect(await prismaUnscoped.part.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({
      name: "ใบปัดน้ำฝน (คู่)",
      priceSatang: 22_000,
    });
  });

  it("refuses a missing name or price, a bad price, and a name already on the list", async () => {
    const add = (name: string, price: string) => createPart(manager(), f.workshopId, { name, price });
    expect(await add("  ", "100")).toEqual({ ok: false, error: "required" });
    expect(await add("น็อต", "")).toEqual({ ok: false, error: "required" });
    expect(await add("น็อต", "-5")).toEqual({ ok: false, error: "invalidPrice" });
    expect(await add("น็อต", "abc")).toEqual({ ok: false, error: "invalidPrice" });
    expect(await add("ก".repeat(121), "1")).toEqual({ ok: false, error: "nameTooLong" });
    expect(await add("กรองอากาศ", "300")).toEqual({ ok: false, error: "partTaken" });
    const [filter] = await findParts(manager(), "กรองอากาศ");
    expect(await updatePart(manager(), filter!.id, { name: "ผ้าเบรกหน้า", price: "1" })).toEqual({
      ok: false,
      error: "partTaken",
    });
    expect(await updatePart(manager(), "no-such-part", { name: "x", price: "1" })).toEqual({
      ok: false,
      error: "notFound",
    });
  });

  it("is the Manager's alone: the Clerk and the Mechanic cannot change the list", async () => {
    const [part] = await findParts(manager(), "กรองอากาศ");
    for (const who of [f.clerkA, f.mechanicA]) {
      const db = forStaff(f.actor(who));
      await expect(createPart(db, f.workshopId, { name: "x", price: "1" }), who.role).rejects.toThrow(AccessError);
      await expect(updatePart(db, part!.id, { name: "x", price: "1" }), who.role).rejects.toThrow(AccessError);
    }
  });
});
