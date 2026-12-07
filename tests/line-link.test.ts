import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import {
  addRegularDriver,
  changeContractHolder,
  createCar,
  createCooperative,
  getCar,
  removeRegularDriver,
} from "@/lib/cars";
import { prismaUnscoped } from "@/lib/db";
import {
  carsForLineUser,
  createLineLink,
  hashLinkToken,
  LINK_LIFETIME_MS,
  linkablePeople,
  lineLinkState,
  redeemLineLink,
  tokenInMessage,
  unlinkLine,
  type LinkStaff,
} from "@/lib/line-link";
import { handleLineWebhook, verifyLineSignature } from "@/lib/line-webhook";
import th from "@/messages/th.json";
import { createFixture, type Fixture } from "./fixture";

/**
 * Issue 28: a person's LINE linked to a car with a one-time link. One test or
 * more per rule and per "Done when" line. Everyone, every car and every LINE
 * user here is made up; nothing is sent to LINE.
 */

const run = `ll-${Date.now()}`;
let f: Fixture;
let coopId: string;
let plates = 0;
let lineUsers = 0;

const SECRET = "made-up-channel-secret";
const as = (who: Fixture["clerkA"]): LinkStaff => ({ ...f.actor(who), staffId: who.id, name: who.name });
const newLineUser = () => `U${run}-${++lineUsers}`;
const replies = th.lineLink.reply;

/** A car with a Contract Holder and one regular Driver, all made up. */
async function car() {
  const db = forStaff(f.actor(f.clerkA));
  const made = await createCar(db, f.workshopId, { plate: `7ภถ${1000 + ++plates}`, cooperativeId: coopId });
  if (!made.ok) throw new Error(made.error);
  const holder = await changeContractHolder(db, f.workshopId, made.id, { name: `ผู้ถือ ${plates}` }, new Date("2026-01-01"));
  if (!holder.ok) throw new Error(holder.error);
  const regular = await addRegularDriver(db, f.workshopId, made.id, { name: `คนขับ ${plates}` });
  if (!regular.ok) throw new Error(regular.error);
  const people = (await getCar(db, made.id))!;
  return {
    carId: made.id,
    plate: made.plate,
    holderId: people.contract!.driver.id,
    regularId: people.regularDrivers[0]!.driver.id,
    regularRowId: regular.id,
  };
}

async function link(who: Fixture["clerkA"], carId: string, driverId: string, now?: Date) {
  const made = await createLineLink(as(who), carId, driverId, now);
  if (!made.ok) throw new Error(made.error);
  return made.token;
}

async function linked(carId: string, driverId: string, lineUserId = newLineUser()) {
  const token = await link(f.clerkA, carId, driverId);
  const used = await redeemLineLink(token, lineUserId);
  if (!used.ok) throw new Error(used.reason);
  return { token, lineUserId };
}

/** One LINE webhook call, signed as LINE signs it. */
async function webhook(events: unknown[], secret = SECRET) {
  const raw = JSON.stringify({ destination: "Uworkshop", events });
  const signature = createHmac("sha256", secret).update(raw).digest("base64");
  const sent: { replyToken: string; text: string }[] = [];
  const status = await handleLineWebhook(raw, signature, {
    secret: SECRET,
    reply: async (replyToken, messages) => {
      for (const message of messages) sent.push({ replyToken, text: String(message.text) });
    },
  });
  return { status, sent };
}

const textFrom = (userId: string, text: string, replyToken = "reply-1") => ({
  type: "message",
  replyToken,
  source: { type: "user", userId },
  message: { type: "text", id: "1", text },
});

const linkRows = (carId: string) => prismaUnscoped.lineLink.findMany({ where: { workshopId: f.workshopId, carId } });

beforeAll(async () => {
  f = await createFixture(run);
  const coop = await createCooperative(forStaff(f.actor(f.manager)), f.workshopId, "สหกรณ์ทดสอบ");
  if (!coop.ok) throw new Error(coop.error);
  coopId = coop.id;
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

describe("rule: Sales or the Clerk makes a link for one person on one car", () => {
  it("Sales, the Clerk and the Manager make one; it holds only the secret's hash", async () => {
    const { carId, holderId } = await car();
    for (const who of [f.salesA, f.clerkA, f.manager]) {
      const made = await createLineLink(as(who), carId, holderId);
      expect(made.ok, who.role).toBe(true);
      if (!made.ok) continue;
      expect(made.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
      expect(made.expiresAt.getTime() - Date.now()).toBeGreaterThan(LINK_LIFETIME_MS - 60_000);
      const row = await prismaUnscoped.lineLink.findUnique({ where: { tokenHash: hashLinkToken(made.token) } });
      expect(row).toMatchObject({ carId, driverId: holderId, createdByName: who.name, usedAt: null });
      expect(JSON.stringify(row)).not.toContain(made.token);
    }
  });

  it("a Mechanic and a Storekeeper cannot", async () => {
    const { carId, holderId } = await car();
    for (const who of [f.mechanicA, f.storekeeperA]) {
      await expect(createLineLink(as(who), carId, holderId)).rejects.toBeInstanceOf(AccessError);
    }
    expect(await linkRows(carId)).toHaveLength(0);
  });

  it("each link is for one person on one car", async () => {
    const one = await car();
    const two = await car();
    const token = await link(f.salesA, one.carId, one.holderId);
    expect(await redeemLineLink(token, newLineUser())).toEqual({ ok: true, plate: one.plate });
    const people = (await linkablePeople(forStaff(f.actor(f.salesA)), one.carId))!.people;
    expect(people.find((p) => p.id === one.holderId)?.link).not.toBeNull();
    expect(people.find((p) => p.id === one.regularId)?.link).toBeNull();
    expect((await linkablePeople(forStaff(f.actor(f.salesA)), two.carId))!.people.every((p) => !p.link)).toBe(true);
  });

  it("the person's secret is never returned through a person's client", async () => {
    const { carId, holderId } = await car();
    await linked(carId, holderId);
    for (const who of [f.manager, f.clerkA, f.salesA]) {
      const text = JSON.stringify(await forStaff(f.actor(who)).lineLink.findMany({ where: { carId } }));
      expect(text, who.role).not.toMatch(new RegExp(`tokenHash|lineUserId|U${run}`));
    }
  });
});

describe("rule: the person opens it once in LINE and is linked from then on", () => {
  it("sending the link's message in LINE links that LINE user, and the reply says so in Thai", async () => {
    const { carId, plate, holderId } = await car();
    const token = await link(f.salesA, carId, holderId);
    const user = newLineUser();
    expect(tokenInMessage(`เชื่อม LINE กับรถ 7ภถ 1 #${token}`)).toBe(token);
    const { status, sent } = await webhook([textFrom(user, `เชื่อม LINE กับรถ ${plate} #${token}`)]);
    expect(status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain("เรียบร้อยแล้ว");
    expect(sent[0]!.text).toMatch(/[฀-๿]/);
    expect(await carsForLineUser(f.workshopId, user)).toEqual([{ carId, plate, driverId: holderId }]);
  });

  it("opening the page first changes nothing; only the message links", async () => {
    const { carId, plate, holderId } = await car();
    const token = await link(f.clerkA, carId, holderId);
    expect(await lineLinkState(token)).toEqual({ state: "ready", plate });
    expect(await lineLinkState(token)).toEqual({ state: "ready", plate });
    expect((await linkRows(carId))[0]!.usedAt).toBeNull();
  });

  it("a new link for the same person and car replaces the old one", async () => {
    const { carId, holderId } = await car();
    const first = await linked(carId, holderId);
    const second = await linked(carId, holderId);
    expect(await carsForLineUser(f.workshopId, first.lineUserId)).toEqual([]);
    expect(await carsForLineUser(f.workshopId, second.lineUserId)).toHaveLength(1);
    const standing = (await linkRows(carId)).filter((row) => row.usedAt && !row.unlinkedAt);
    expect(standing).toHaveLength(1);
  });

  it("one LINE account stands for one person: it cannot be linked as someone else", async () => {
    const { carId, holderId, regularId } = await car();
    const { lineUserId } = await linked(carId, holderId);
    const token = await link(f.clerkA, carId, regularId);
    expect(await redeemLineLink(token, lineUserId)).toEqual({ ok: false, reason: "lineTaken" });
    // The same person on a second car is fine.
    const other = await car();
    await changeContractHolder(forStaff(f.actor(f.clerkA)), f.workshopId, other.carId, { driverId: holderId }, new Date("2026-02-01"));
    const again = await link(f.clerkA, other.carId, holderId);
    expect((await redeemLineLink(again, lineUserId)).ok).toBe(true);
    expect((await carsForLineUser(f.workshopId, lineUserId)).map((c) => c.carId).sort()).toEqual([carId, other.carId].sort());
  });

  it("the database holds it too, for requests that overlap past the check", async () => {
    // What a second, overlapping request would write once the first has
    // committed: under the trigger's lock it waits, then sees that link.
    const { carId, holderId, regularId } = await car();
    const { lineUserId } = await linked(carId, holderId);
    const token = await link(f.clerkA, carId, regularId);
    await expect(
      prismaUnscoped.lineLink.update({
        where: { tokenHash: hashLinkToken(token) },
        data: { usedAt: new Date(), lineUserId },
      }),
    ).rejects.toThrow(/another person/);
  });
});

describe("rule: only the car's Contract Holder and its named regular Drivers can be linked", () => {
  it("both can; anyone else is refused when the link is made", async () => {
    const { carId, holderId, regularId } = await car();
    const stranger = await prismaUnscoped.driver.create({ data: { workshopId: f.workshopId, name: "คนอื่น" } });
    expect((await createLineLink(as(f.salesA), carId, holderId)).ok).toBe(true);
    expect((await createLineLink(as(f.salesA), carId, regularId)).ok).toBe(true);
    expect(await createLineLink(as(f.salesA), carId, stranger.id)).toEqual({ ok: false, error: "notLinkable" });
    expect(await createLineLink(as(f.salesA), "no-such-car", holderId)).toEqual({ ok: false, error: "notFound" });
  });

  it("a person who stopped driving the car before opening the link is refused, in Thai", async () => {
    const { carId, regularId, regularRowId } = await car();
    const token = await link(f.salesA, carId, regularId);
    expect((await removeRegularDriver(forStaff(f.actor(f.clerkA)), regularRowId)).ok).toBe(true);
    expect(await lineLinkState(token)).toEqual({ state: "notAllowed" });
    const { sent } = await webhook([textFrom(newLineUser(), `#${token}`)]);
    expect(sent[0]!.text).toBe(replies.notAllowed);
    expect((await linkRows(carId)).every((row) => row.usedAt == null)).toBe(true);
  });
});

describe("rule: the LINE contact belongs to the person, not the car", () => {
  it("when the Contract Holder changes, the old one can no longer act for that car", async () => {
    const { carId, holderId } = await car();
    const { lineUserId } = await linked(carId, holderId);
    expect(await carsForLineUser(f.workshopId, lineUserId)).toHaveLength(1);

    const db = forStaff(f.actor(f.clerkA));
    const changed = await changeContractHolder(db, f.workshopId, carId, { name: "ผู้ถือคนใหม่" }, new Date("2026-06-01"));
    expect(changed.ok).toBe(true);
    expect(await carsForLineUser(f.workshopId, lineUserId)).toEqual([]);
    const after = (await getCar(db, carId))!;
    expect(after.lineLinked).toEqual([]);
    // The new Contract Holder is not linked by the old one's LINE.
    expect(after.contract!.driver.id).not.toBe(holderId);
    // The record stays, without the LINE user.
    const [row] = await linkRows(carId);
    expect(row).toMatchObject({ driverId: holderId, lineUserId: null });
    expect(row!.unlinkedAt).toBeInstanceOf(Date);
  });

  it("even if the contract changes elsewhere, a standing link no longer acts for the car", async () => {
    // As when the cooperative's own records change who holds the car.
    const { carId, holderId } = await car();
    const { lineUserId } = await linked(carId, holderId);
    await prismaUnscoped.contractPeriod.updateMany({
      where: { workshopId: f.workshopId, carId, endsOn: null },
      data: { endsOn: new Date("2026-06-01") },
    });
    expect(await carsForLineUser(f.workshopId, lineUserId)).toEqual([]);
  });

  it("a regular Driver who is removed no longer acts for the car", async () => {
    const { carId, regularId, regularRowId } = await car();
    const { lineUserId } = await linked(carId, regularId);
    await removeRegularDriver(forStaff(f.actor(f.clerkA)), regularRowId);
    expect(await carsForLineUser(f.workshopId, lineUserId)).toEqual([]);
  });

  it("a regular Driver who becomes the Contract Holder stays linked", async () => {
    const { carId, regularId } = await car();
    const { lineUserId } = await linked(carId, regularId);
    const db = forStaff(f.actor(f.clerkA));
    expect((await changeContractHolder(db, f.workshopId, carId, { driverId: regularId }, new Date("2026-06-01"))).ok).toBe(true);
    expect(await carsForLineUser(f.workshopId, lineUserId)).toHaveLength(1);
  });
});

describe("rule: a link works once and expires", () => {
  it("a second use is refused, whoever sends it", async () => {
    const { carId, holderId } = await car();
    const { token, lineUserId } = await linked(carId, holderId);
    expect(await redeemLineLink(token, lineUserId)).toEqual({ ok: false, reason: "used" });
    expect(await redeemLineLink(token, newLineUser())).toEqual({ ok: false, reason: "used" });
    expect(await lineLinkState(token)).toEqual({ state: "used" });
  });

  it("a delayed second use changes nothing, not even the person's newer link", async () => {
    // A request read link A as unused; meanwhile A was used and then
    // replaced by B. When the delayed request goes on, it must not unlink B.
    const { carId, holderId } = await car();
    const a = await linked(carId, holderId);
    const stale = await prismaUnscoped.lineLink.findUnique({
      where: { tokenHash: hashLinkToken(a.token) },
      select: { id: true, workshopId: true, carId: true, driverId: true, expiresAt: true, usedAt: true, car: { select: { plate: true } } },
    });
    const b = await linked(carId, holderId, a.lineUserId);
    const spy = vi.spyOn(prismaUnscoped.lineLink, "findUnique").mockResolvedValueOnce({ ...stale!, usedAt: null } as never);
    try {
      expect(await redeemLineLink(a.token, a.lineUserId)).toEqual({ ok: false, reason: "used" });
    } finally {
      spy.mockRestore();
    }
    const standing = await prismaUnscoped.lineLink.findUnique({ where: { tokenHash: hashLinkToken(b.token) } });
    expect(standing).toMatchObject({ unlinkedAt: null, lineUserId: a.lineUserId });
    expect(await carsForLineUser(f.workshopId, a.lineUserId)).toHaveLength(1);
  });

  it("a link not used in time is refused", async () => {
    const { carId, holderId } = await car();
    const token = await link(f.clerkA, carId, holderId, new Date(Date.now() - LINK_LIFETIME_MS - 1000));
    expect(await lineLinkState(token)).toEqual({ state: "expired" });
    expect(await redeemLineLink(token, newLineUser())).toEqual({ ok: false, reason: "expired" });
    expect((await linkRows(carId))[0]!.usedAt).toBeNull();
  });

  it("the database itself refuses a second use and a use after expiry", async () => {
    const { carId, holderId } = await car();
    await linked(carId, holderId);
    const [used] = await linkRows(carId);
    await expect(
      prismaUnscoped.lineLink.update({ where: { id: used!.id }, data: { usedAt: new Date(), lineUserId: "Uother" } }),
    ).rejects.toThrow();

    const token = await link(f.clerkA, carId, holderId, new Date(Date.now() - LINK_LIFETIME_MS - 1000));
    await expect(
      prismaUnscoped.lineLink.update({
        where: { tokenHash: hashLinkToken(token) },
        data: { usedAt: new Date(), lineUserId: newLineUser() },
      }),
    ).rejects.toThrow();
  });
});

describe("done when: a linked person appears on the car with their LINE marked as connected", () => {
  it("the car the counter finds, the car's page and its LINE page all show it", async () => {
    const { carId, holderId, regularId } = await car();
    await linked(carId, holderId);
    for (const who of [f.clerkA, f.manager, f.salesA]) {
      const db = forStaff(f.actor(who));
      expect((await getCar(db, carId))!.lineLinked, who.role).toEqual([holderId]);
      const people = (await linkablePeople(db, carId))!.people;
      expect(people.find((p) => p.id === holderId)!.link!.linkedAt).toBeInstanceOf(Date);
      expect(people.find((p) => p.id === regularId)!.link).toBeNull();
    }
  });
});

describe("done when: a used or expired link refuses, with a message in Thai", () => {
  it("the reply in LINE says why, in Thai", async () => {
    const { carId, holderId } = await car();
    const { token } = await linked(carId, holderId);
    const expired = await link(f.clerkA, carId, holderId, new Date(Date.now() - LINK_LIFETIME_MS - 1000));
    const { sent } = await webhook([
      textFrom(newLineUser(), `#${token}`, "r-used"),
      textFrom(newLineUser(), `#${expired}`, "r-expired"),
      textFrom(newLineUser(), `#${"A".repeat(24)}`, "r-unknown"),
    ]);
    expect(sent).toEqual([
      { replyToken: "r-used", text: replies.used },
      { replyToken: "r-expired", text: replies.expired },
      { replyToken: "r-unknown", text: replies.unknown },
    ]);
    for (const { text } of sent) expect(text).toMatch(/[฀-๿]/);
  });

  it("the link's page knows the same, before anything is sent", async () => {
    const { carId, holderId } = await car();
    const { token } = await linked(carId, holderId);
    expect((await lineLinkState(token)).state).toBe("used");
    expect((await lineLinkState("not-a-link")).state).toBe("unknown");
    expect((await lineLinkState("B".repeat(24))).state).toBe("unknown");
  });
});

describe("done when: staff can unlink a person", () => {
  it("Sales or the counter unlinks; the LINE user is forgotten and no longer acts for the car", async () => {
    for (const who of [f.salesA, f.clerkA, f.manager]) {
      const { carId, holderId } = await car();
      const { lineUserId } = await linked(carId, holderId);
      const people = (await linkablePeople(forStaff(f.actor(who)), carId))!.people;
      const linkId = people.find((p) => p.id === holderId)!.link!.id;
      expect(await unlinkLine(as(who), linkId), who.role).toEqual({ ok: true });
      expect(await carsForLineUser(f.workshopId, lineUserId)).toEqual([]);
      expect((await getCar(forStaff(f.actor(who)), carId))!.lineLinked).toEqual([]);
      const row = await prismaUnscoped.lineLink.findUnique({ where: { id: linkId } });
      expect(row).toMatchObject({ lineUserId: null, unlinkedByName: who.name });
      // Unlinking twice finds nothing left to unlink.
      expect(await unlinkLine(as(who), linkId)).toEqual({ ok: false, error: "notFound" });
    }
  });

  it("a Mechanic cannot unlink anyone", async () => {
    const { carId, holderId } = await car();
    await linked(carId, holderId);
    const [row] = await linkRows(carId);
    await expect(unlinkLine(as(f.mechanicA), row!.id)).rejects.toBeInstanceOf(AccessError);
  });

  it("the person can be linked again with a new link", async () => {
    const { carId, holderId } = await car();
    const { lineUserId } = await linked(carId, holderId);
    const [row] = await linkRows(carId);
    await unlinkLine(as(f.clerkA), row!.id);
    const again = await link(f.clerkA, carId, holderId);
    expect((await redeemLineLink(again, lineUserId)).ok).toBe(true);
    expect(await carsForLineUser(f.workshopId, lineUserId)).toHaveLength(1);
  });
});

describe("done when: nobody can link themselves to a car without a link from staff", () => {
  it("adding the account, or typing a plate or a name, links nobody and gets no reply", async () => {
    const { carId, plate } = await car();
    const user = newLineUser();
    const { status, sent } = await webhook([
      { type: "follow", replyToken: "r-follow", source: { type: "user", userId: user } },
      textFrom(user, plate),
      textFrom(user, `ผู้ถือ ${plates} #`),
    ]);
    expect(status).toBe(200);
    expect(sent).toEqual([]);
    expect(await carsForLineUser(f.workshopId, user)).toEqual([]);
    expect(await linkRows(carId)).toHaveLength(0);
  });

  it("a made-up or altered secret links nobody", async () => {
    const { carId, holderId } = await car();
    const token = await link(f.clerkA, carId, holderId);
    const altered = (token[0] === "A" ? "B" : "A") + token.slice(1);
    const user = newLineUser();
    expect(await redeemLineLink(altered, user)).toEqual({ ok: false, reason: "unknown" });
    expect(await redeemLineLink(`${token}x`, user)).toEqual({ ok: false, reason: "unknown" });
    expect(await carsForLineUser(f.workshopId, user)).toEqual([]);
  });

  it("a request not signed by LINE, or signed with another secret, changes nothing", async () => {
    const { carId, holderId } = await car();
    const token = await link(f.clerkA, carId, holderId);
    const raw = JSON.stringify({ events: [textFrom(newLineUser(), `#${token}`)] });
    const reply = async () => {};
    expect(await handleLineWebhook(raw, null, { secret: SECRET, reply })).toBe(401);
    expect(await handleLineWebhook(raw, "bm90LWEtc2lnbmF0dXJl", { secret: SECRET, reply })).toBe(401);
    expect(await handleLineWebhook(raw, "x", { secret: "", reply })).toBe(401);
    expect((await webhook([textFrom(newLineUser(), `#${token}`)], "another-secret")).status).toBe(401);
    expect(verifyLineSignature(raw, createHmac("sha256", SECRET).update(raw).digest("base64"), SECRET)).toBe(true);
    expect((await linkRows(carId))[0]!.usedAt).toBeNull();
  });

  it("a message in a group links nobody: a group is not one person", async () => {
    const { carId, holderId } = await car();
    const token = await link(f.clerkA, carId, holderId);
    const { sent } = await webhook([
      { type: "message", replyToken: "r", source: { type: "group", groupId: "G1", userId: newLineUser() }, message: { type: "text", text: `#${token}` } },
    ]);
    expect(sent).toEqual([]);
    expect((await linkRows(carId))[0]!.usedAt).toBeNull();
  });

  it("the database refuses a link that was never an unused link from staff", async () => {
    const { carId, holderId } = await car();
    await expect(
      prismaUnscoped.lineLink.create({
        data: {
          workshopId: f.workshopId,
          carId,
          driverId: holderId,
          tokenHash: `${run}-forged`,
          createdByStaffId: f.clerkA.id,
          createdByName: "x",
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: new Date(),
          lineUserId: newLineUser(),
        },
      }),
    ).rejects.toThrow();
  });
});
