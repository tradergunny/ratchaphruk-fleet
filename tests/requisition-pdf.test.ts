import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forStaff } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { handOver, signForParts } from "@/lib/handover";
import { createPart, updatePart } from "@/lib/parts";
import { can } from "@/lib/permissions";
import { renderRequisitionPdf } from "@/lib/requisition-pdf";
import { createRequisition, type Requester } from "@/lib/requisitions";
import { createFixture, TEST_PIN, type Fixture } from "./fixture";

/**
 * Issue 19: the frozen PDF of a signed Parts Requisition. One test or more
 * per "Done when" line. Everyone and every part here is made up.
 */

const run = `pdf-${Date.now()}`;
let f: Fixture;
let pads: string;
const SIGNED = "M10 10L20 20L30 25L40 30L50 30L60 28L70 20L80 12";

const as = (who: Fixture["clerkA"]): Requester => ({ ...f.actor(who), staffId: who.id, name: who.name });
const ascii = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

/** A workshop requisition from mechanicA, handed over and signed at Branch A. */
async function signedRequisition() {
  const sent = await createRequisition(as(f.mechanicA), { lines: [{ partId: pads, quantity: 4 }] });
  if (!sent.ok) throw new Error(sent.error);
  const line = await prismaUnscoped.requisitionLine.findFirstOrThrow({ where: { requisitionId: sent.id } });
  const handed = await handOver(as(f.storekeeperA), sent.id, [{ lineId: line.id, quantity: 2 }]);
  if (!handed.ok) throw new Error(handed.error);
  const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id: sent.id } });
  const signed = await signForParts(as(f.storekeeperA), sent.id, {
    mechanicId: f.mechanicA.id,
    pin: TEST_PIN,
    signature: SIGNED,
    seen: row.handedOverAt!.toISOString(),
  });
  if (!signed.ok) throw new Error(signed.error);
  return sent.id;
}

beforeAll(async () => {
  f = await createFixture(run);
  const part = await createPart(forStaff(f.actor(f.manager)), f.workshopId, {
    name: "ผ้าเบรกหน้า (ทดสอบ)",
    price: "900",
  });
  if (!part.ok) throw new Error(part.error);
  pads = part.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("signing saves one frozen PDF", () => {
  it("produces a PDF, in Thai, the moment the Mechanic signs", async () => {
    const id = await signedRequisition();
    const row = await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } });
    expect(row.pdf).not.toBeNull();
    const text = ascii(row.pdf!);
    expect(text.startsWith("%PDF-")).toBe(true);
    // The Thai font is embedded: the text is set in it, not in a Latin font.
    expect(text).toContain("IBMPlexSansThai");
  });

  it("does not change when a part is renamed afterwards, and cannot be replaced", async () => {
    const id = await signedRequisition();
    const before = (await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } })).pdf!;

    const renamed = await updatePart(forStaff(f.actor(f.manager)), pads, { name: "ผ้าเบรกหน้า ชื่อใหม่", price: "950" });
    expect(renamed).toEqual({ ok: true });
    const after = (await prismaUnscoped.partsRequisition.findUniqueOrThrow({ where: { id } })).pdf!;
    expect(Buffer.from(after).equals(Buffer.from(before))).toBe(true);

    // Stored, not rebuilt: and the stored copy itself is frozen (issue 18's trigger).
    await expect(
      prismaUnscoped.partsRequisition.update({ where: { id }, data: { pdf: Buffer.from("%PDF-fake") } }),
    ).rejects.toThrow();
    await updatePart(forStaff(f.actor(f.manager)), pads, { name: "ผ้าเบรกหน้า (ทดสอบ)", price: "900" });
  });

  it("the database refuses a signed requisition without its PDF", async () => {
    const sent = await createRequisition(as(f.mechanicA), { lines: [{ partId: pads, quantity: 1 }] });
    if (!sent.ok) throw new Error(sent.error);
    await expect(
      prismaUnscoped.partsRequisition.update({
        where: { id: sent.id },
        data: {
          status: "SIGNED",
          handedOverByStaffId: f.storekeeperA.id,
          handedOverByName: "x",
          handedOverAt: new Date(),
          receivedByStaffId: f.mechanicA.id,
          receivedByName: "x",
          signedAt: new Date(),
          signature: SIGNED,
        },
      }),
    ).rejects.toThrow();
  });
});

describe("who can open it", () => {
  it("the Storekeeper, the Clerk and the Manager may; a Mechanic and Sales may not", () => {
    expect(can("STOREKEEPER", "requisition.pdf")).toBe(true);
    expect(can("CLERK", "requisition.pdf")).toBe(true);
    expect(can("MANAGER", "requisition.pdf")).toBe(true);
    expect(can("MECHANIC", "requisition.pdf")).toBe(false);
    expect(can("SALES", "requisition.pdf")).toBe(false);
  });

  it("another Branch cannot reach it, whoever asks", async () => {
    const id = await signedRequisition();
    for (const who of [f.mechanicB, f.clerkB]) {
      const row = await forStaff(f.actor(who)).partsRequisition.findUnique({ where: { id }, select: { pdf: true } });
      expect(row).toBeNull();
    }
    for (const who of [f.clerkA, f.storekeeperA, f.manager]) {
      const row = await forStaff(f.actor(who)).partsRequisition.findUnique({ where: { id }, select: { pdf: true } });
      expect(row?.pdf).toBeTruthy();
    }
  });
});

describe("the PDF itself", () => {
  it("renders a requisition for the workshop with a swapped and an unavailable part", async () => {
    const bytes = await renderRequisitionPdf({
      workshopName: "อู่ทดสอบ",
      branchName: "สาขา A",
      plate: null,
      visitNumber: null,
      workTitle: null,
      requestedByName: "ช่าง ทดสอบ",
      createdAt: new Date("2026-12-07T03:00:00Z"),
      lines: [
        { name: "ผ้าเช็ดมือ", quantity: 5, givenName: "ผ้าเช็ดมือ", givenQuantity: 3 },
        { name: "ถุงมือ", quantity: 1, givenName: "ถุงมือยาง", givenQuantity: 1 },
        { name: "น้ำยา", quantity: 1, givenName: "น้ำยา", givenQuantity: 0 },
      ],
      handedOverByName: "ห้องอะไหล่ ทดสอบ",
      handedOverAt: new Date("2026-12-07T03:05:00Z"),
      receivedByName: "ช่าง ทดสอบ",
      signedAt: new Date("2026-12-07T03:06:00Z"),
      signature: SIGNED,
    });
    expect(ascii(bytes).startsWith("%PDF-")).toBe(true);
    expect(bytes.length).toBeGreaterThan(5000);
  });

  it("runs onto more pages for a long requisition instead of drawing past the page", async () => {
    const long = "ชื่ออะไหล่ยาวมากสำหรับทดสอบการขึ้นบรรทัดใหม่ในตารางอะไหล่";
    const bytes = await renderRequisitionPdf({
      workshopName: "อู่ทดสอบ",
      branchName: "สาขา A",
      plate: "9ทฉ3001",
      visitNumber: 4,
      workTitle: "เปลี่ยนผ้าเบรกหน้า",
      requestedByName: "ช่าง ทดสอบ",
      createdAt: new Date(),
      lines: Array.from({ length: 30 }, (_, i) => ({
        name: `${i + 1} ${long}`,
        quantity: 4,
        givenName: i % 3 === 0 ? `แทน ${i + 1} ${long}` : `${i + 1} ${long}`,
        givenQuantity: i % 5 === 0 ? 0 : 2,
      })),
      handedOverByName: "ห้องอะไหล่ ทดสอบ",
      handedOverAt: new Date(),
      receivedByName: "ช่าง ทดสอบ",
      signedAt: new Date(),
      signature: SIGNED,
    });
    const pages = ascii(bytes).match(/\/Type \/Page\b/g) ?? [];
    expect(pages.length).toBeGreaterThan(1);
  });
});
