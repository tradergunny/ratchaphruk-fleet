import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prismaUnscoped } from "@/lib/db";
import { PIN_LOCK_MS, PIN_MAX_FAILURES, verifyPin } from "@/lib/pin";
import { isValidPin } from "@/lib/pin-format";
import { currentStaff, signInWithPassword, signInWithPin } from "@/lib/sign-in";
import { resolveTablet, tabletStaff } from "@/lib/tablet";
import { forWorkshop } from "@/lib/tenant";
import { createFixture, TEST_PASSWORD, TEST_PIN, type Fixture } from "./fixture";

/**
 * The two ways in (lib/sign-in.ts), the PIN's lock (lib/pin.ts) and the
 * Tablet (lib/tablet.ts): who gets in, where, and when a session stops
 * being good.
 */

const run = `si-${Date.now()}`;
const WRONG_PIN = "0000";
let f: Fixture;

beforeAll(async () => {
  f = await createFixture(run);
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

const unlock = (staffId: string) =>
  prismaUnscoped.staff.update({
    where: { id: staffId },
    data: { pinFailedCount: 0, pinLockedUntil: null },
  });

describe("a PIN is four digits", () => {
  it("accepts exactly four digits and nothing else", () => {
    expect(isValidPin("0000")).toBe(true);
    expect(isValidPin("4826")).toBe(true);
    for (const bad of ["", "123", "12345", "12a4", " 1234", "๑๒๓๔", "1234\n"]) {
      expect(isValidPin(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("email and password: Managers, Clerks and Sales", () => {
  it("signs in with the right password and carries role and Branch", async () => {
    expect(await signInWithPassword(f.clerkA.email!, TEST_PASSWORD)).toMatchObject({
      staffId: f.clerkA.id,
      role: "CLERK",
      branchId: f.branchA.id,
      via: "password",
      tabletId: null,
    });
    expect(await signInWithPassword(f.manager.email!, TEST_PASSWORD)).toMatchObject({
      role: "MANAGER",
      branchId: null,
    });
    expect(await signInWithPassword(f.salesA.email!, TEST_PASSWORD)).toMatchObject({
      role: "SALES",
    });
    // Email is matched whatever its case or spacing.
    expect(
      await signInWithPassword(`  ${f.clerkA.email!.toUpperCase()} `, TEST_PASSWORD),
    ).not.toBeNull();
  });

  it("refuses a wrong password, an unknown email and empty fields", async () => {
    expect(await signInWithPassword(f.clerkA.email!, "wrong-password")).toBeNull();
    expect(await signInWithPassword(`${run}-nobody@test.local`, TEST_PASSWORD)).toBeNull();
    expect(await signInWithPassword("", TEST_PASSWORD)).toBeNull();
    expect(await signInWithPassword(f.clerkA.email!, "")).toBeNull();
  });

  it("refuses a Mechanic by email even if a login row exists for them", async () => {
    const email = `${run}-mech@test.local`;
    const login = await prismaUnscoped.user.create({
      data: {
        workshopId: f.workshopId,
        staffId: f.mechanicB.id,
        email,
        passwordHash: (await prismaUnscoped.user.findFirstOrThrow({
          where: { staffId: f.clerkA.id },
        })).passwordHash,
      },
    });
    expect(await signInWithPassword(email, TEST_PASSWORD)).toBeNull();
    await prismaUnscoped.user.delete({ where: { id: login.id } });
  });

  it("refuses a deactivated person and staff of a closed Branch", async () => {
    await prismaUnscoped.staff.update({ where: { id: f.salesA.id }, data: { active: false } });
    expect(await signInWithPassword(f.salesA.email!, TEST_PASSWORD)).toBeNull();
    await prismaUnscoped.staff.update({ where: { id: f.salesA.id }, data: { active: true } });

    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: false } });
    expect(await signInWithPassword(f.clerkB.email!, TEST_PASSWORD)).toBeNull();
    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: true } });
    expect(await signInWithPassword(f.clerkB.email!, TEST_PASSWORD)).not.toBeNull();
  });
});

describe("the Tablet", () => {
  it("is recognised by its secret, and by nothing else", async () => {
    expect(await resolveTablet(f.tabletA.token)).toMatchObject({
      id: f.tabletA.id,
      branchId: f.branchA.id,
      branchName: "สาขา A",
    });
    expect(await resolveTablet(undefined)).toBeNull();
    expect(await resolveTablet("")).toBeNull();
    expect(await resolveTablet(f.tabletA.id)).toBeNull();
    expect(await resolveTablet(`${f.tabletA.token}x`)).toBeNull();
  });

  it("lists only its own Branch's Mechanics and Storekeepers who have a PIN", async () => {
    const tablet = (await resolveTablet(f.tabletA.token))!;
    const listed = await tabletStaff(tablet);
    expect(listed.map((person) => person.id).sort()).toEqual(
      [f.mechanicA.id, f.storekeeperA.id].sort(),
    );
    // Names and roles only: no hash, no Branch, nothing else.
    expect(Object.keys(listed[0]!).sort()).toEqual(["id", "name", "role"]);

    await prismaUnscoped.staff.update({ where: { id: f.mechanicA.id }, data: { active: false } });
    expect((await tabletStaff(tablet)).map((person) => person.id)).toEqual([f.storekeeperA.id]);
    await prismaUnscoped.staff.update({ where: { id: f.mechanicA.id }, data: { active: true } });
  });

  it("stops being a Tablet when revoked or when its Branch closes", async () => {
    await prismaUnscoped.tablet.update({
      where: { id: f.tabletB.id },
      data: { revokedAt: new Date() },
    });
    expect(await resolveTablet(f.tabletB.token)).toBeNull();
    expect(await signInWithPin(f.tabletB.token, f.mechanicB.id, TEST_PIN)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    await prismaUnscoped.tablet.update({ where: { id: f.tabletB.id }, data: { revokedAt: null } });

    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: false } });
    expect(await resolveTablet(f.tabletB.token)).toBeNull();
    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: true } });
    expect(await resolveTablet(f.tabletB.token)).not.toBeNull();
  });
});

describe("name and PIN on a Tablet: Mechanics and Storekeepers", () => {
  it("signs a Mechanic in on their own Branch's Tablet", async () => {
    const result = await signInWithPin(f.tabletA.token, f.mechanicA.id, TEST_PIN);
    expect(result).toMatchObject({
      ok: true,
      signedIn: {
        staffId: f.mechanicA.id,
        userId: null,
        role: "MECHANIC",
        branchId: f.branchA.id,
        via: "pin",
        tabletId: f.tabletA.id,
      },
    });
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, TEST_PIN)).toMatchObject({
      ok: true,
    });
  });

  it("one person signs out and the next signs in on the same Tablet", async () => {
    // Signing out is dropping the session; the Tablet's secret stays. The
    // next person needs only their own name and PIN.
    const first = await signInWithPin(f.tabletA.token, f.mechanicA.id, TEST_PIN);
    const second = await signInWithPin(f.tabletA.token, f.storekeeperA.id, TEST_PIN);
    expect(first.ok && first.signedIn.staffId).toBe(f.mechanicA.id);
    expect(second.ok && second.signedIn.staffId).toBe(f.storekeeperA.id);
    expect(second.ok && second.signedIn.role).toBe("STOREKEEPER");
  });

  it("refuses the right PIN without a Tablet, or on another Branch's Tablet", async () => {
    expect(await signInWithPin(undefined, f.mechanicA.id, TEST_PIN)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(await signInWithPin("not-a-tablet-secret-at-all", f.mechanicA.id, TEST_PIN)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(await signInWithPin(f.tabletB.token, f.mechanicA.id, TEST_PIN)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    // And none of those counted against the PIN.
    const untouched = await prismaUnscoped.staff.findUniqueOrThrow({ where: { id: f.mechanicA.id } });
    expect(untouched.pinFailedCount).toBe(0);
  });

  it("refuses a Clerk, Sales or Manager by PIN, even one who has a PIN on file", async () => {
    const pinHash = (await prismaUnscoped.staff.findUniqueOrThrow({ where: { id: f.mechanicA.id } }))
      .pinHash;
    await prismaUnscoped.staff.update({ where: { id: f.clerkA.id }, data: { pinHash } });
    for (const who of [f.clerkA, f.salesA, f.manager]) {
      expect(await signInWithPin(f.tabletA.token, who.id, TEST_PIN), who.role).toEqual({
        ok: false,
        reason: "unavailable",
      });
    }
    await prismaUnscoped.staff.update({ where: { id: f.clerkA.id }, data: { pinHash: null } });
  });

  it("a wrong PIN is wrong, and a malformed one is never checked as right", async () => {
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, WRONG_PIN)).toEqual({
      ok: false,
      reason: "wrong",
    });
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, `${TEST_PIN} `)).toEqual({
      ok: false,
      reason: "wrong",
    });
    await unlock(f.storekeeperA.id);
  });
});

describe("the PIN's lock", () => {
  const db = () => forWorkshop(f.workshopId);

  it(`locks after ${PIN_MAX_FAILURES} wrong PINs in a row, and then refuses the right one`, async () => {
    const now = new Date("2026-11-21T03:00:00Z");
    for (let attempt = 1; attempt < PIN_MAX_FAILURES; attempt++) {
      expect(await verifyPin(db(), f.mechanicA.id, WRONG_PIN, now)).toEqual({
        ok: false,
        reason: "wrong",
      });
    }
    const locking = await verifyPin(db(), f.mechanicA.id, WRONG_PIN, now);
    expect(locking).toMatchObject({ ok: false, reason: "locked" });
    const until = new Date(now.getTime() + PIN_LOCK_MS);
    expect(locking.ok === false && locking.lockedUntil).toEqual(until);

    // Locked: the right PIN is refused too, and the lock does not get longer.
    const during = new Date(now.getTime() + PIN_LOCK_MS - 1000);
    expect(await verifyPin(db(), f.mechanicA.id, TEST_PIN, during)).toEqual({
      ok: false,
      reason: "locked",
      lockedUntil: until,
    });

    // After five minutes the right PIN works and the count starts again.
    const after = new Date(now.getTime() + PIN_LOCK_MS + 1000);
    expect(await verifyPin(db(), f.mechanicA.id, TEST_PIN, after)).toEqual({ ok: true });
    const row = await prismaUnscoped.staff.findUniqueOrThrow({ where: { id: f.mechanicA.id } });
    expect(row).toMatchObject({ pinFailedCount: 0, pinLockedUntil: null });
  });

  it("a right PIN clears the count of wrong ones", async () => {
    await verifyPin(db(), f.mechanicA.id, WRONG_PIN);
    await verifyPin(db(), f.mechanicA.id, WRONG_PIN);
    expect(await verifyPin(db(), f.mechanicA.id, TEST_PIN)).toEqual({ ok: true });
    for (let attempt = 1; attempt < PIN_MAX_FAILURES; attempt++) {
      expect(await verifyPin(db(), f.mechanicA.id, WRONG_PIN)).toMatchObject({ reason: "wrong" });
    }
    await unlock(f.mechanicA.id);
  });

  it("guesses sent at the same moment are still counted one by one", async () => {
    // The race: many guesses all read "not locked, no wrong PINs yet" before
    // any of them has written. Played out here in a fixed order: every guess
    // is handed that same stale reading, while its writes are real. (Truly
    // simultaneous queries are not used because the local dev database
    // cannot be trusted with them.)
    const real = db();
    const stale = await real.staff.findUnique({
      where: { id: f.mechanicB.id },
      select: { active: true, pinHash: true, pinFailedCount: true, pinLockedUntil: true },
    });
    const racing = {
      staff: {
        findUnique: async () => stale,
        findUniqueOrThrow: real.staff.findUniqueOrThrow.bind(real.staff),
        update: real.staff.update.bind(real.staff),
        updateMany: real.staff.updateMany.bind(real.staff),
      },
    } as never;

    const results = [];
    for (let guess = 0; guess < PIN_MAX_FAILURES * 2; guess++) {
      results.push(await verifyPin(racing, f.mechanicB.id, WRONG_PIN));
    }
    const wrong = results.filter((r) => !r.ok && r.reason === "wrong").length;
    const locked = results.filter((r) => !r.ok && r.reason === "locked").length;
    // Fewer than the limit are ever judged; the rest find the PIN locked.
    expect(wrong).toBe(PIN_MAX_FAILURES - 1);
    expect(locked).toBe(PIN_MAX_FAILURES + 1);
    // Even the RIGHT PIN, arriving with the same stale reading, is refused.
    expect(await verifyPin(racing, f.mechanicB.id, TEST_PIN)).toMatchObject({ reason: "locked" });
    expect(await verifyPin(real, f.mechanicB.id, TEST_PIN)).toMatchObject({ reason: "locked" });
    await unlock(f.mechanicB.id);
  });

  it("someone with no PIN, or deactivated, cannot be checked at all", async () => {
    expect(await verifyPin(db(), f.clerkA.id, TEST_PIN)).toEqual({ ok: false, reason: "unavailable" });
    expect(await verifyPin(db(), "no-such-person", TEST_PIN)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("a session is checked again on every request", () => {
  const password = () =>
    ({ workshopId: f.workshopId, staffId: f.clerkA.id, via: "password", tabletId: null }) as const;
  const pin = () =>
    ({ workshopId: f.workshopId, staffId: f.mechanicA.id, via: "pin", tabletId: f.tabletA.id }) as const;

  it("returns today's role and Branch", async () => {
    expect(await currentStaff(password())).toMatchObject({ role: "CLERK", branchId: f.branchA.id });
    expect(await currentStaff(pin())).toMatchObject({ role: "MECHANIC", branchId: f.branchA.id });
  });

  it("ends when the person is deactivated", async () => {
    await prismaUnscoped.staff.update({ where: { id: f.clerkA.id }, data: { active: false } });
    expect(await currentStaff(password())).toBeNull();
    await prismaUnscoped.staff.update({ where: { id: f.clerkA.id }, data: { active: true } });
    expect(await currentStaff(password())).not.toBeNull();
  });

  it("ends a PIN session when its Tablet is revoked", async () => {
    await prismaUnscoped.tablet.update({
      where: { id: f.tabletA.id },
      data: { revokedAt: new Date() },
    });
    expect(await currentStaff(pin())).toBeNull();
    // The Clerk at a desk is not affected.
    expect(await currentStaff(password())).not.toBeNull();
    await prismaUnscoped.tablet.update({ where: { id: f.tabletA.id }, data: { revokedAt: null } });
  });

  it("ends when the Branch closes, and when the way in no longer fits the role", async () => {
    await prismaUnscoped.branch.update({ where: { id: f.branchA.id }, data: { active: false } });
    expect(await currentStaff(password())).toBeNull();
    expect(await currentStaff(pin())).toBeNull();
    await prismaUnscoped.branch.update({ where: { id: f.branchA.id }, data: { active: true } });

    // A Mechanic's PIN session cannot outlive a move to another Branch...
    await prismaUnscoped.staff.update({
      where: { id: f.mechanicA.id },
      data: { branchId: f.branchB.id },
    });
    expect(await currentStaff(pin())).toBeNull();
    await prismaUnscoped.staff.update({
      where: { id: f.mechanicA.id },
      data: { branchId: f.branchA.id },
    });
    // ...and a session is never good for another Workshop's Staff id.
    expect(await currentStaff({ ...password(), staffId: "no-such-person" })).toBeNull();
    expect(await currentStaff({ ...pin(), tabletId: null })).toBeNull();
  });
});
