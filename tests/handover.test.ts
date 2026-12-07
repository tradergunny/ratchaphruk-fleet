import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { createCar, createCooperative } from "@/lib/cars";
import { prismaUnscoped } from "@/lib/db";
import { branchMechanics, handOver, signForParts, type GivenInput } from "@/lib/handover";
import { createPart } from "@/lib/parts";
import { PIN_MAX_FAILURES } from "@/lib/pin";
import { createRequisition, getRequisition, waitingRequisitions, type Requester } from "@/lib/requisitions";
import { cleanSignature, strokesToPath } from "@/lib/signature";
import { openVisit } from "@/lib/visits";
import { addWork } from "@/lib/work";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 18: the Storekeeper hands the parts over and the Mechanic signs.
 * One test or more per "Done when" line, through each person's own client.
 * Everyone and every part here is made up.
 */

const run = `ho-${Date.now()}`;
let f: Fixture;
let pads: string;
let oil: string;
let workItemId: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Requester => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** A requisition from mechanicA for the work on the car, as given. */
async function ask(lines: Parameters<typeof createRequisition>[1]["lines"]) {
  const sent = await createRequisition(as(f.mechanicA), { workItemId, lines });
  if (!sent.ok) throw new Error(sent.error);
  const rows = await prismaUnscoped.requisitionLine.findMany({
    where: { requisitionId: sent.id },
    orderBy: { position: "asc" },
    select: { id: true },
  });
  return { id: sent.id, lineIds: rows.map((row) => row.id) };
}

async function seenOf(id: string) {
  const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } });
  return row.handedOverAt!.toISOString();
}

async function handOverAndSign(id: string, given: GivenInput[]) {
  const handed = await handOver(as(f.storekeeperA), id, given);
  if (!handed.ok) throw new Error(handed.error);
  const signed = await signForParts(as(f.storekeeperA), id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: await seenOf(id),
  });
  if (!signed.ok) throw new Error(signed.error);
}

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const coop = await createCooperative(manager, f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  const a = await createPart(manager, f.workshopId, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  const b = await createPart(manager, f.workshopId, { name: "น้ำมันเบรก (ทดสอบ)", price: "180" });
  if (!a.ok || !b.ok) throw new Error("parts");
  pads = a.id;
  oil = b.id;
  const car = await createCar(forStaff(f.actor(f.clerkA)), f.workshopId, { plate: "9ทฉ2001", cooperativeId: coop.id });
  if (!car.ok) throw new Error(car.error);
  const visit = await openVisit(as(f.clerkA), {
    carId: car.id,
    mileage: "100000",
    symptom: "เบรกมีเสียง",
    chargedName: "ผู้รับผิดชอบ ทดสอบ",
  });
  if (!visit.ok) throw new Error(visit.error);
  const work = await addWork(as(f.mechanicA), visit.id, { text: "เปลี่ยนผ้าเบรกหน้า" });
  if (!work.ok) throw new Error(work.error);
  workItemId = work.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("only what was received counts, beside what was asked for", () => {
  it("4 pads handed over as 2 are signed for as 2, and still show 4 asked for", async () => {
    const { id, lineIds } = await ask([{ partId: pads, quantity: 4 }]);
    await handOverAndSign(id, [{ lineId: lineIds[0]!, quantity: 2 }]);

    const view = await getRequisition(forStaff(f.actor(f.mechanicA)), id);
    expect(view?.status).toBe("SIGNED");
    expect(view?.lines).toEqual([
      expect.objectContaining({ partId: pads, quantity: 4, givenPartId: pads, givenQuantity: 2 }),
    ]);
  });

  it("shows a swapped item and an unavailable item as such", async () => {
    const { id, lineIds } = await ask([
      { partId: pads, quantity: 1 },
      { partId: oil, quantity: 1 },
    ]);
    await handOverAndSign(id, [
      { lineId: lineIds[0]!, partId: null, name: "ผ้าเบรกหน้า ยี่ห้ออื่น", quantity: 1 },
      { lineId: lineIds[1]!, quantity: 0 },
    ]);
    const view = await getRequisition(forStaff(f.actor(f.storekeeperA)), id);
    expect(view?.lines).toEqual([
      expect.objectContaining({ partId: pads, name: "ผ้าเบรกหน้า (ทดสอบ)", givenPartId: null, givenName: "ผ้าเบรกหน้า ยี่ห้ออื่น" }),
      expect.objectContaining({ partId: oil, givenPartId: oil, givenQuantity: 0 }),
    ]);
  });

  it("matches a typed name to the Parts List, keeping what was typed", async () => {
    const { id, lineIds } = await ask([{ name: "น้ำมันเบรก dot3", quantity: 1 }]);
    const handed = await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, partId: oil, quantity: 1 }]);
    expect(handed).toEqual({ ok: true });
    const line = await prismaUnscoped.requisitionLine.findUniqueOrThrow({ where: { id: lineIds[0]! } });
    expect(line).toMatchObject({
      partId: null,
      name: "น้ำมันเบรก dot3",
      givenPartId: oil,
      givenName: "น้ำมันเบรก (ทดสอบ)",
      givenQuantity: 1,
    });
  });

  it("can be corrected until the Mechanic signs", async () => {
    const { id, lineIds } = await ask([{ partId: pads, quantity: 2 }]);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    expect(await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 2 }])).toEqual({ ok: true });
    const line = await prismaUnscoped.requisitionLine.findUniqueOrThrow({ where: { id: lineIds[0]! } });
    expect(line.givenQuantity).toBe(2);
  });
});

describe("the Mechanic signs with name, finger and PIN", () => {
  it("saves the drawn signature, who handed over, who received and the time", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    const before = new Date();
    await handOverAndSign(id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      status: "SIGNED",
      handedOverByStaffId: f.storekeeperA.id,
      handedOverByName: f.storekeeperA.name,
      receivedByStaffId: f.mechanicA.id,
      receivedByName: f.mechanicA.name,
      signature: SIGNED,
    });
    expect(row.signedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
    expect(row.handedOverAt!.getTime()).toBeLessThanOrEqual(row.signedAt!.getTime());
  });

  it("a wrong PIN cannot sign, and five lock the Mechanic out", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    const seen = await seenOf(id);
    const attempt = (pin: string) =>
      signForParts(as(f.storekeeperA), id, { mechanicId: f.mechanicA.id, pin, signature: SIGNED, seen });

    expect(await attempt("0000")).toEqual({ ok: false, error: "wrongPin" });
    expect((await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } })).status).toBe("HANDED_OVER");

    for (let i = 2; i < PIN_MAX_FAILURES; i++) await attempt("0000");
    expect(await attempt("0000")).toEqual({ ok: false, error: "lockedPin" });
    expect(await attempt(TEST_PIN)).toEqual({ ok: false, error: "lockedPin" });

    await prismaUnscoped.staff.update({
      where: { id: f.mechanicA.id },
      data: { pinFailedCount: 0, pinLockedUntil: null },
    });
    expect(await attempt(TEST_PIN)).toEqual({ ok: true });
  });

  it("needs a drawn signature, and asking again does not use up a PIN attempt", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    const sign = (signature: unknown) =>
      signForParts(as(f.storekeeperA), id, { mechanicId: f.mechanicA.id, pin: "0000", signature, seen: "" });
    expect(await sign("")).toEqual({ ok: false, error: "notSigned" });
    expect(await sign("M1 1")).toEqual({ ok: false, error: "notSigned" });
    const staff = await prismaUnscoped.staff.findUniqueOrThrow({ where: { id: f.mechanicA.id } });
    expect(staff.pinFailedCount).toBe(0);
  });

  it("refuses a signature for a handover changed after the Mechanic looked", async () => {
    const { id, lineIds } = await ask([{ partId: pads, quantity: 4 }]);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 4 }]);
    const seen = await seenOf(id);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    const signed = await signForParts(as(f.storekeeperA), id, {
      mechanicId: f.mechanicA.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen,
    });
    expect(signed).toEqual({ ok: false, error: "changed" });
  });

  it("cannot be signed before the parts are handed over", async () => {
    const { id } = await ask([{ partId: oil, quantity: 1 }]);
    const signed = await signForParts(as(f.storekeeperA), id, {
      mechanicId: f.mechanicA.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen: "",
    });
    expect(signed).toEqual({ ok: false, error: "notHandedOver" });
  });

  it("only a Mechanic of this Branch signs here", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    const seen = await seenOf(id);
    for (const other of [f.mechanicB, f.storekeeperA]) {
      const signed = await signForParts(as(f.storekeeperA), id, {
        mechanicId: other.id,
        pin: TEST_PIN,
        signature: SIGNED,
        seen,
      });
      expect(signed).toEqual({ ok: false, error: "notFound" });
    }
    const names = await branchMechanics(f.workshopId, f.branchA.id);
    expect(names).toEqual([{ id: f.mechanicA.id, name: f.mechanicA.name }]);
  });
});

describe("after signing, nothing can change", () => {
  it("refuses another handover, another signature, and any direct write", async () => {
    const { id, lineIds } = await ask([{ partId: pads, quantity: 1 }]);
    await handOverAndSign(id, [{ lineId: lineIds[0]!, quantity: 1 }]);

    expect(await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 0 }])).toEqual({
      ok: false,
      error: "alreadySigned",
    });
    expect(
      await signForParts(as(f.storekeeperA), id, {
        mechanicId: f.mechanicA.id,
        pin: TEST_PIN,
        signature: SIGNED,
        seen: await seenOf(id),
      }),
    ).toEqual({ ok: false, error: "alreadySigned" });

    // Even past every rule in lib/, the database refuses (the migration's trigger).
    await expect(
      prismaUnscoped.partsRequisition.update({ where: { id }, data: { receivedByName: "คนอื่น" } }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.requisitionLine.update({ where: { id: lineIds[0]! }, data: { givenQuantity: 5 } }),
    ).rejects.toThrow();
    await expect(
      prismaUnscoped.requisitionLine.create({
        data: {
          workshopId: f.workshopId,
          branchId: f.branchA.id,
          requisitionId: id,
          name: "เพิ่มทีหลัง",
          quantity: 1,
          position: 9,
        },
      }),
    ).rejects.toThrow();
    // Nor can it, or any of its rows, be deleted.
    await expect(prismaUnscoped.requisitionLine.delete({ where: { id: lineIds[0]! } })).rejects.toThrow();
    await expect(prismaUnscoped.requisitionLine.deleteMany({ where: { requisitionId: id } })).rejects.toThrow();
    await expect(prismaUnscoped.partsRequisition.delete({ where: { id } })).rejects.toThrow();
    const line = await prismaUnscoped.requisitionLine.findUniqueOrThrow({ where: { id: lineIds[0]! } });
    expect(line.givenQuantity).toBe(1);
  });

  it("a requisition not yet signed can still have its rows removed", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    await expect(prismaUnscoped.requisitionLine.delete({ where: { id: lineIds[0]! } })).resolves.toBeTruthy();
    await expect(prismaUnscoped.partsRequisition.delete({ where: { id } })).resolves.toBeTruthy();
  });

  it("leaves the parts room's queue once signed", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    const queue = async () => (await waitingRequisitions(forStaff(f.actor(f.storekeeperA)))).map((r) => r.id);
    expect(await queue()).toContain(id);
    await handOver(as(f.storekeeperA), id, [{ lineId: lineIds[0]!, quantity: 1 }]);
    expect(await queue()).toContain(id);
    const signed = await signForParts(as(f.storekeeperA), id, {
      mechanicId: f.mechanicA.id,
      pin: TEST_PIN,
      signature: SIGNED,
      seen: await seenOf(id),
    });
    expect(signed).toEqual({ ok: true });
    expect(await queue()).not.toContain(id);
  });
});

describe("who may hand over, and what they see", () => {
  it("only the Storekeeper hands over and takes signatures", async () => {
    const { id, lineIds } = await ask([{ partId: oil, quantity: 1 }]);
    for (const who of [f.mechanicA, f.clerkA, f.manager]) {
      await expect(handOver(as(who), id, [{ lineId: lineIds[0]!, quantity: 1 }])).rejects.toThrow(AccessError);
      await expect(
        signForParts(as(who), id, { mechanicId: f.mechanicA.id, pin: TEST_PIN, signature: SIGNED, seen: "" }),
      ).rejects.toThrow(AccessError);
    }
  });

  it("refuses a handover that leaves a row out, or a bad quantity", async () => {
    const { id, lineIds } = await ask([
      { partId: oil, quantity: 1 },
      { partId: pads, quantity: 1 },
    ]);
    const keeper = as(f.storekeeperA);
    expect(await handOver(keeper, id, [{ lineId: lineIds[0]!, quantity: 1 }])).toEqual({ ok: false, error: "changed" });
    expect(
      await handOver(keeper, id, [
        { lineId: lineIds[0]!, quantity: 1 },
        { lineId: lineIds[1]!, quantity: -1 },
      ]),
    ).toEqual({ ok: false, error: "invalidQuantity" });
    expect(
      await handOver(keeper, id, [
        { lineId: lineIds[0]!, quantity: 1 },
        { lineId: lineIds[1]!, partId: null, name: "  ", quantity: 1 },
      ]),
    ).toEqual({ ok: false, error: "partNameRequired" });
  });

  it("shows no price to the Storekeeper or the Mechanic", async () => {
    const { id, lineIds } = await ask([{ partId: pads, quantity: 1 }]);
    await handOverAndSign(id, [{ lineId: lineIds[0]!, partId: oil, quantity: 1 }]);
    for (const who of [f.storekeeperA, f.mechanicA]) {
      const view = await getRequisition(forStaff(f.actor(who)), id);
      expect(view).not.toBeNull();
      expect(JSON.stringify(view)).not.toMatch(/Satang|90000|18000/);
    }
  });
});

describe("the drawn signature", () => {
  it("is kept as path data inside its box, and a tap is not a signature", () => {
    const path = strokesToPath([
      [
        [0, 0],
        [700, 250],
        [10.4, 9.6],
      ],
      [[5, 5]],
    ]);
    expect(path).toBe("M0 0L600 200L10 10M5 5");
    expect(cleanSignature(SIGNED)).toBe(SIGNED);
    expect(cleanSignature("M1 1L2 2")).toBeNull();
    expect(cleanSignature("M700 1L2 2L3 3L4 4L5 5L6 6L7 7L8 8")).toBeNull();
    expect(cleanSignature("<script>")).toBeNull();
    expect(cleanSignature(42)).toBeNull();
  });
});
