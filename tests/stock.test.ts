import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { addDaysInput, todayInput } from "@/lib/dates";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts, type GivenInput } from "@/lib/handover";
import { bangkokDay } from "@/lib/overview";
import { createPart, findParts, setPartCounted } from "@/lib/parts";
import { partsFile, partsReport, partTotals } from "@/lib/parts-file";
import { can } from "@/lib/permissions";
import { createRequisition, type LineInput, type Requester } from "@/lib/requisitions";
import { leftAt, recentStockEntries, recordStock, stockLeft, type Recorder, type StockInput } from "@/lib/stock";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";
import { readCells, unzipText } from "./xlsx-read";

/**
 * Issue 61, as the founder ruled it on 2026-12-08: tyres left in stock. One
 * test or more per rule and per "Done when" line. Everyone and every part
 * here is made up.
 */

const run = `st-${Date.now()}`;
let f: Fixture;
let tyreEv: string;
let tyreCar: string;
let pads: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";
// Each step of the story at its own moment, in order, and all of it in
// today's Bangkok day: "today's" file must hold today's handouts whatever
// the hour the tests run. A step is a minute, or less in the first hours
// after Bangkok midnight, so that the earliest moment (150 steps back) is
// still today.
const started = Date.now();
const sinceMidnight = started - bangkokDay(todayInput(new Date(started)))!.start.getTime();
const STEP = Math.max(1, Math.min(60 * 1000, Math.floor(sinceMidnight / 200)));
const at = (stepsAgo: number) => new Date(started - stepsAgo * STEP);

const as = (who: Fixture["clerkA"]): Requester & Recorder => ({ ...f.actor(who), staffId: who.id, name: who.name });

/** Runs `act` as if it were `when`: the clock is set, only for Date. */
async function on<T>(when: Date, act: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(when);
  try {
    return await act();
  } finally {
    vi.useRealTimers();
  }
}

/** A requisition for the workshop from mechanicA, handed over in full by storekeeperA, signed unless told not to. */
async function handout(lines: LineInput[], options: { sign?: boolean } = {}) {
  const sent = await createRequisition(as(f.mechanicA), { lines });
  if (!sent.ok) throw new Error(sent.error);
  const rows = await prismaUnscoped.requisitionLine.findMany({ where: { requisitionId: sent.id }, orderBy: { position: "asc" } });
  const given: GivenInput[] = rows.map((row) => ({ lineId: row.id, quantity: row.quantity }));
  const handed = await handOver(as(f.storekeeperA), sent.id, given);
  if (!handed.ok) throw new Error(handed.error);
  if (options.sign === false) return;
  const head = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
  const signed = await signForParts(as(f.storekeeperA), sent.id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: head.handedOverAt!.toISOString(),
  });
  if (!signed.ok) throw new Error(signed.error);
}

async function record(who: Fixture["clerkA"], input: Partial<StockInput> & { partId: string }, when = new Date()) {
  return recordStock(as(who), { kind: "RECEIVED", quantity: "1", day: todayInput(when), ...input }, when);
}

beforeAll(async () => {
  f = await createFixture(run);
  const manager = forStaff(f.actor(f.manager));
  const ids: string[] = [];
  for (const [name, price] of [
    ["ยางรถ EP (ทดสอบ)", "2500"],
    ["ยางรถสันดาป (ทดสอบ)", "1800"],
    ["ผ้าเบรกหน้า (ทดสอบ)", "900"],
  ]) {
    const part = await createPart(manager, f.workshopId, { name: name!, price: price! });
    if (!part.ok) throw new Error(part.error);
    ids.push(part.id);
  }
  [tyreEv, tyreCar, pads] = ids as [string, string, string];
  // The Manager counts the two kinds of tyres; brake pads are not counted.
  for (const id of [tyreEv, tyreCar]) {
    const counted = await setPartCounted(manager, id, true);
    if (!counted.ok) throw new Error(counted.error);
  }

  // Before counting starts: 2 EV tyres handed out, already off the shelf.
  await on(at(120), () => handout([{ partId: tyreEv, quantity: 2 }]));
  // The opening count, then 3 more come in.
  const opening = await record(f.storekeeperA, { partId: tyreEv, kind: "OPENING", quantity: "10" }, at(90));
  const received = await record(f.storekeeperA, { partId: tyreEv, quantity: "3", note: "ส่งจากร้านยาง" }, at(60));
  if (!opening.ok || !received.ok) throw new Error("stock");
  // 4 handed out and signed for; 5 more handed over but not signed; pads too.
  await on(at(30), () => handout([{ partId: tyreEv, quantity: 4 }, { partId: pads, quantity: 2 }]));
  await on(at(20), () => handout([{ partId: tyreEv, quantity: 5 }], { sign: false }));
});

afterAll(async () => {
  vi.useRealTimers();
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("Done when: an opening count of 10, 3 received and 4 signed for shows 9 left", () => {
  it("shows 9 at the Branch, to the Storekeeper, the Clerk and the Manager alike", async () => {
    for (const who of [f.storekeeperA, f.clerkA, f.manager]) {
      const stock = await stockLeft(forStaff(f.actor(who)));
      const here = stock.get(tyreEv)!.find((s) => s.branchId === f.branchA.id);
      expect(here, who.role).toEqual({ branchId: f.branchA.id, left: 9, started: true });
    }
  });

  it("is worked out, never typed: handouts before counting started and unsigned ones do not count", async () => {
    // 10 + 3 - 4: not the 2 from before the opening count, not the 5 still unsigned.
    const stock = await stockLeft(forStaff(f.actor(f.manager)));
    expect(leftAt(stock.get(tyreEv)!, f.branchA.id)).toBe(9);
    // As it stood before the 4 were signed for: 13.
    expect(leftAt((await stockLeft(forStaff(f.actor(f.manager)), { at: at(45) })).get(tyreEv)!, f.branchA.id)).toBe(13);
    // Before anything was recorded, counting had not started.
    expect((await stockLeft(forStaff(f.actor(f.manager)), { at: at(100) })).get(tyreEv)).toEqual([
      { branchId: f.branchA.id, left: 0, started: false },
      { branchId: f.branchB.id, left: 0, started: false },
    ]);
  });

  it("each Branch has its own: Branch A's handouts never touch Branch B", async () => {
    const stock = await stockLeft(forStaff(f.actor(f.manager)));
    expect(stock.get(tyreEv)!.find((s) => s.branchId === f.branchB.id)).toEqual({
      branchId: f.branchB.id,
      left: 0,
      started: false,
    });
    // A Clerk sees only their own Branch.
    expect((await stockLeft(forStaff(f.actor(f.clerkA)))).get(tyreEv)!.map((s) => s.branchId)).toEqual([f.branchA.id]);
  });

  it("a correction is a new entry with its reason, and nothing is changed or deleted", async () => {
    expect(await record(f.storekeeperA, { partId: tyreCar, kind: "CORRECTION", quantity: "-1" })).toEqual({
      ok: false,
      error: "reasonRequired",
    });
    const opening = await record(f.manager, { partId: tyreCar, branchId: f.branchB.id, kind: "OPENING", quantity: "6" });
    expect(opening.ok).toBe(true);
    const fixed = await record(f.manager, {
      partId: tyreCar,
      branchId: f.branchB.id,
      kind: "CORRECTION",
      quantity: "-2",
      note: "นับใหม่ ขาด 2 เส้น",
    });
    expect(fixed.ok).toBe(true);
    const stock = await stockLeft(forStaff(f.actor(f.manager)));
    expect(leftAt(stock.get(tyreCar)!, f.branchB.id)).toBe(4);
    // The database refuses to change or delete an entry, whoever asks.
    const id = (fixed as { id: string }).id;
    await expect(prismaUnscoped.stockEntry.update({ where: { id }, data: { quantity: 9 } })).rejects.toThrow();
    await expect(prismaUnscoped.stockEntry.delete({ where: { id } })).rejects.toThrow();
    expect((await prismaUnscoped.stockEntry.findUniqueOrThrow({ where: { id } })).quantity).toBe(-2);
    const latest = await recentStockEntries(forStaff(f.actor(f.manager)), { branchId: f.branchB.id });
    expect(latest.map((e) => [e.partName, e.kind, e.quantity, e.note])).toEqual([
      ["ยางรถสันดาป (ทดสอบ)", "CORRECTION", -2, "นับใหม่ ขาด 2 เส้น"],
      ["ยางรถสันดาป (ทดสอบ)", "OPENING", 6, null],
    ]);
  });

  it("refuses what cannot be right", async () => {
    // An opening count only as the Branch's first entry, in the app and in the database.
    expect(await record(f.storekeeperA, { partId: tyreEv, kind: "OPENING", quantity: "1" })).toEqual({
      ok: false,
      error: "openingNotFirst",
    });
    const entry = {
      workshopId: f.workshopId,
      branchId: f.branchA.id,
      partId: tyreEv,
      day: new Date(),
      recordedByStaffId: f.storekeeperA.id,
      recordedByName: "x",
    };
    await expect(prismaUnscoped.stockEntry.create({ data: { ...entry, kind: "OPENING", quantity: 1 } })).rejects.toThrow();
    // Two first entries at the same moment cannot both be saved: each waits
    // for the other (the trigger's lock), and one opening count per Branch
    // and part is a unique index besides.
    const [index] = await prismaUnscoped.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE indexname = 'stock_entries_one_opening'`;
    expect(index?.indexdef).toMatch(/UNIQUE INDEX .* WHERE \(kind = 'OPENING'::"StockEntryKind"\)/);
    // Received is above zero; no entry is zero; a day still to come is refused.
    for (const quantity of ["-3", "0", "1.5", "สาม"]) {
      expect(await record(f.storekeeperA, { partId: tyreEv, quantity }), quantity).toEqual({
        ok: false,
        error: "invalidQuantity",
      });
    }
    await expect(prismaUnscoped.stockEntry.create({ data: { ...entry, kind: "RECEIVED", quantity: -3 } })).rejects.toThrow();
    await expect(prismaUnscoped.stockEntry.create({ data: { ...entry, kind: "CORRECTION", quantity: -3 } })).rejects.toThrow();
    expect(await record(f.storekeeperA, { partId: tyreEv, day: addDaysInput(todayInput(), 1) })).toEqual({
      ok: false,
      error: "futureDay",
    });
  });
});

describe("Done when: a part that is not counted shows no remaining figure", () => {
  it("has no figure, and takes no stock", async () => {
    const manager = forStaff(f.actor(f.manager));
    const stock = await stockLeft(manager);
    expect(stock.has(pads)).toBe(false);
    expect([...stock.keys()].sort()).toEqual([tyreEv, tyreCar].sort());
    expect(await record(f.storekeeperA, { partId: pads, quantity: "4" })).toEqual({ ok: false, error: "notCounted" });
    await expect(
      prismaUnscoped.stockEntry.create({
        data: {
          workshopId: f.workshopId,
          branchId: f.branchA.id,
          partId: pads,
          kind: "RECEIVED",
          quantity: 4,
          day: new Date(),
          recordedByStaffId: f.storekeeperA.id,
          recordedByName: "x",
        },
      }),
    ).rejects.toThrow();
    // The Parts List says which parts are counted.
    const listed = await findParts(manager, "(ทดสอบ)");
    expect(Object.fromEntries(listed.map((p) => [p.name, p.counted]))).toEqual({
      "ผ้าเบรกหน้า (ทดสอบ)": false,
      "ยางรถ EP (ทดสอบ)": true,
      "ยางรถสันดาป (ทดสอบ)": true,
    });
  });

  it("a part no longer counted keeps its entries and shows no figure", async () => {
    const manager = forStaff(f.actor(f.manager));
    const extra = await createPart(manager, f.workshopId, { name: "ยางอะไหล่ (ทดสอบ)", price: "1000" });
    if (!extra.ok) throw new Error(extra.error);
    await setPartCounted(manager, extra.id, true);
    expect((await record(f.storekeeperA, { partId: extra.id, quantity: "2" })).ok).toBe(true);
    await setPartCounted(manager, extra.id, false);
    expect((await stockLeft(manager)).has(extra.id)).toBe(false);
    expect(await prismaUnscoped.stockEntry.count({ where: { partId: extra.id } })).toBe(1);
  });
});

describe("Done when: only the Manager and the Storekeeper record stock, and only the Manager chooses the counted parts", () => {
  it("holds the permissions", () => {
    for (const role of ["MANAGER", "STOREKEEPER"] as const) expect(can(role, "stock.record"), role).toBe(true);
    for (const role of ["CLERK", "MECHANIC", "SALES"] as const) expect(can(role, "stock.record"), role).toBe(false);
    for (const role of ["CLERK", "MECHANIC", "STOREKEEPER", "SALES"] as const) {
      expect(can(role, "parts.manage"), role).toBe(false);
    }
  });

  it("refuses anyone else, in lib/stock.ts and at the data layer", async () => {
    for (const who of [f.clerkA, f.mechanicA, f.salesA]) {
      await expect(record(who, { partId: tyreEv })).rejects.toThrow(AccessError);
      await expect(
        forStaff(f.actor(who)).stockEntry.create({
          data: {
            workshopId: f.workshopId,
            branchId: f.branchA.id,
            partId: tyreEv,
            kind: "RECEIVED",
            quantity: 1,
            day: new Date(),
            recordedByStaffId: who.id,
            recordedByName: "x",
          },
        }),
        who.role,
      ).rejects.toThrow(AccessError);
    }
  });

  it("a Storekeeper records at their own Branch only", async () => {
    const result = await record(f.storekeeperA, { partId: tyreEv, branchId: f.branchB.id, quantity: "1" });
    if (!result.ok) throw new Error(result.error);
    const row = await prismaUnscoped.stockEntry.findUniqueOrThrow({ where: { id: result.id } });
    expect(row.branchId).toBe(f.branchA.id);
    expect(row.recordedByName).toBe(f.storekeeperA.name);
    // Put it right: the test's own extra tyre is corrected away, as a person would.
    const fixed = await record(f.storekeeperA, { partId: tyreEv, kind: "CORRECTION", quantity: "-1", note: "ทดสอบ" });
    expect(fixed.ok).toBe(true);
  });

  it("only a Manager chooses which parts are counted", async () => {
    for (const who of [f.clerkA, f.storekeeperA, f.mechanicA, f.salesA]) {
      await expect(setPartCounted(forStaff(f.actor(who)), pads, true), who.role).rejects.toThrow(AccessError);
    }
    expect((await prismaUnscoped.part.findUniqueOrThrow({ where: { id: pads } })).counted).toBe(false);
  });

  it("a Mechanic or Sales cannot read stock at all", async () => {
    for (const who of [f.mechanicA, f.salesA]) {
      await expect(forStaff(f.actor(who)).stockEntry.findMany({})).rejects.toThrow(AccessError);
    }
  });
});

describe("Done when: the Excel of issue 21 shows what remains for counted parts", () => {
  it("has a คงเหลือ column after quantity, with a figure only for counted parts", async () => {
    const today = todayInput();
    const report = (await partsReport(f.actor(f.manager), f.branchA.id, today, today))!;
    const rows = partTotals(report.parts, report.stock);
    expect(Object.fromEntries(rows.map((row) => [row.name, [row.quantity, row.left]]))).toEqual({
      // 2 before counting + 4 handed out today at Branch A; 9 left.
      "ยางรถ EP (ทดสอบ)": [6, 9],
      "ผ้าเบรกหน้า (ทดสอบ)": [2, null],
      // Counted, none handed out: still listed, with nothing left at Branch A.
      "ยางรถสันดาป (ทดสอบ)": [0, 0],
    });

    const sheet = unzipText(partsFile(report, new Date()), "xl/worksheets/sheet1.xml");
    const cells = readCells(sheet);
    expect(cells.get("D3")?.text).toBe("คงเหลือ (ชิ้น)");
    const rowOf = (name: string) => [...cells.entries()].find(([ref, c]) => ref.startsWith("B") && c.text === name)![0].slice(1);
    expect(cells.get(`D${rowOf("ยางรถ EP (ทดสอบ)")}`)?.value).toBe(9);
    expect(cells.get(`D${rowOf("ผ้าเบรกหน้า (ทดสอบ)")}`)?.value).toBeUndefined();
  });

  it("over every Branch, adds what is left at each", async () => {
    const today = todayInput();
    const report = (await partsReport(f.actor(f.manager), null, today, today))!;
    expect(Object.fromEntries(report.stock.map((s) => [s.name, s.left]))).toEqual({
      "ยางรถ EP (ทดสอบ)": 9,
      "ยางรถสันดาป (ทดสอบ)": 4,
    });
  });

  it("says what was left at the end of an earlier period", async () => {
    const yesterday = addDaysInput(todayInput(), -1);
    const report = (await partsReport(f.actor(f.manager), f.branchA.id, yesterday, yesterday))!;
    // Nothing was counted yet: the whole story is today's.
    expect(report.stock.find((s) => s.partId === tyreEv)?.left).toBe(0);
    expect(report.parts).toEqual([]);
  });

  it("counts a handout signed between midnight and 07:00 in Bangkok on that Bangkok day, not the UTC day before", async () => {
    // 00:10 on 9 December in Bangkok is 17:10 on the 8th in UTC, a year ago: before the story above.
    const signedAt = new Date("2025-12-08T17:10:00.000Z");
    await on(signedAt, () => handout([{ partId: pads, quantity: 3 }]));
    const day = async (value: string) => {
      const report = (await partsReport(f.actor(f.manager), f.branchA.id, value, value))!;
      return report.parts.map((part) => [part.partName, part.quantity, part.signedAt.toISOString()]);
    };
    expect(await day("2025-12-09")).toEqual([["ผ้าเบรกหน้า (ทดสอบ)", 3, signedAt.toISOString()]]);
    expect(await day("2025-12-08")).toEqual([]);
  });
});
