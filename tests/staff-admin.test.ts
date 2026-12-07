import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError, forStaff } from "@/lib/access";
import { prismaUnscoped } from "@/lib/db";
import { can, homePath, isBranchRole, isPinRole, PERMISSIONS, ROLES } from "@/lib/permissions";
import { signInWithPassword, signInWithPin } from "@/lib/sign-in";
import {
  createBranch,
  createStaff,
  pairTablet,
  renameBranch,
  revokeTablet,
  setBranchActive,
  setPassword,
  setPin,
  setStaffActive,
} from "@/lib/staff-admin";
import { resolveTablet } from "@/lib/tablet";
import { createFixture, TEST_PASSWORD, TEST_PIN, type Fixture } from "./fixture";

/**
 * What a Manager can do in Settings (lib/staff-admin.ts), and that nobody
 * else can: add a Branch, add staff to it, set or reset a PIN, set up and
 * revoke a Tablet. Plus the permission table itself.
 */

const run = `sa-${Date.now()}`;
let f: Fixture;

beforeAll(async () => {
  f = await createFixture(run);
});

afterAll(async () => {
  await f.cleanup();
  await prismaUnscoped.$disconnect();
});

const manager = () => forStaff(f.actor(f.manager));

describe("the permission table", () => {
  it("only Managers and Clerks see prices", () => {
    expect(ROLES.filter((role) => can(role, "price.view"))).toEqual(["MANAGER", "CLERK"]);
  });

  it("Sales may make Appointments, see the oil changes due and link a person's LINE to a car (decision 33), nothing else", () => {
    const allowed = (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((permission) =>
      can("SALES", permission),
    );
    expect(allowed.sort()).toEqual(["appointment.make", "appointments.view", "line.link", "oilchange.view"]);
    expect(homePath("SALES")).toBe("/appointments");
  });

  it("only a Manager manages Branches and staff", () => {
    for (const permission of ["branch.manage", "staff.manage", "workshop.settings"] as const) {
      expect(ROLES.filter((role) => can(role, permission))).toEqual(["MANAGER"]);
    }
  });

  it("every role lands somewhere it may open, and every permission names a role", () => {
    for (const role of ROLES) {
      const home = homePath(role);
      expect(
        home === "/"
          ? can(role, "counter.view") || can(role, "workfloor.view")
          : can(role, "appointments.view"),
        role,
      ).toBe(true);
    }
    for (const roles of Object.values(PERMISSIONS)) expect(roles.length).toBeGreaterThan(0);
  });

  it("Mechanics and Storekeepers use a PIN; only the Manager has no Branch", () => {
    expect(ROLES.filter(isPinRole)).toEqual(["MECHANIC", "STOREKEEPER"]);
    expect(ROLES.filter((role) => !isBranchRole(role))).toEqual(["MANAGER"]);
  });
});

describe("a Manager adds a Branch", () => {
  it("creates, renames, closes and reopens it", async () => {
    const created = await createBranch(manager(), f.workshopId, "  สาขา   C ");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const row = () => prismaUnscoped.branch.findUniqueOrThrow({ where: { id: created.id } });
    expect(await row()).toMatchObject({ name: "สาขา C", workshopId: f.workshopId, active: true });

    expect(await renameBranch(manager(), created.id, "สาขา D")).toEqual({ ok: true });
    expect((await row()).name).toBe("สาขา D");
    expect(await setBranchActive(manager(), created.id, false)).toEqual({ ok: true });
    expect((await row()).active).toBe(false);
    expect(await setBranchActive(manager(), created.id, true)).toEqual({ ok: true });
  });

  it("refuses an empty, an over-long or a taken name", async () => {
    expect(await createBranch(manager(), f.workshopId, "   ")).toEqual({ ok: false, error: "required" });
    expect(await createBranch(manager(), f.workshopId, "ก".repeat(81))).toEqual({
      ok: false,
      error: "nameTooLong",
    });
    expect(await createBranch(manager(), f.workshopId, "สาขา A")).toEqual({
      ok: false,
      error: "branchNameTaken",
    });
    expect(await renameBranch(manager(), f.branchB.id, "สาขา A")).toEqual({
      ok: false,
      error: "branchNameTaken",
    });
    expect(await renameBranch(manager(), "no-such-branch", "x")).toEqual({ ok: false, error: "notFound" });
  });

  it("nobody else can: the data layer refuses, whatever a screen does", async () => {
    for (const who of [f.clerkA, f.salesA, f.mechanicA, f.storekeeperA]) {
      const db = forStaff(f.actor(who));
      await expect(createBranch(db, f.workshopId, `${run} ${who.role}`), who.role).rejects.toThrow(
        AccessError,
      );
      await expect(setBranchActive(db, f.branchA.id, false), who.role).rejects.toThrow(AccessError);
    }
    expect((await prismaUnscoped.branch.findUniqueOrThrow({ where: { id: f.branchA.id } })).active).toBe(
      true,
    );
  });
});

describe("a Manager adds staff to a Branch", () => {
  it("a Mechanic gets a PIN and no login, and can then sign in on the Branch's Tablet", async () => {
    const created = await createStaff(manager(), f.workshopId, {
      branchId: f.branchA.id,
      name: "ช่างใหม่ ตัวอย่าง",
      role: "MECHANIC",
      pin: "7391",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const row = await prismaUnscoped.staff.findUniqueOrThrow({
      where: { id: created.id },
      include: { user: true },
    });
    expect(row).toMatchObject({ role: "MECHANIC", branchId: f.branchA.id, user: null });
    expect(row.pinHash).not.toContain("7391");
    expect(row.pinSetAt).toBeInstanceOf(Date);

    expect(await signInWithPin(f.tabletA.token, created.id, "7391")).toMatchObject({ ok: true });
    // Not on the other Branch's Tablet.
    expect(await signInWithPin(f.tabletB.token, created.id, "7391")).toMatchObject({ ok: false });
  });

  it("a Clerk or Sales person gets an email login and no PIN", async () => {
    const email = `${run}-new-clerk@test.local`;
    const created = await createStaff(manager(), f.workshopId, {
      branchId: f.branchB.id,
      name: "เคาน์เตอร์ใหม่ ตัวอย่าง",
      role: "CLERK",
      email: `  ${email.toUpperCase()} `,
      password: "first-password",
    });
    expect(created.ok).toBe(true);
    expect(await signInWithPassword(email, "first-password")).toMatchObject({
      role: "CLERK",
      branchId: f.branchB.id,
    });
    const row = await prismaUnscoped.staff.findFirstOrThrow({ where: { user: { email } } });
    expect(row.pinHash).toBeNull();
  });

  it("refuses what a form can get wrong, and leaves nothing half made", async () => {
    const base = { branchId: f.branchA.id, name: "x ตัวอย่าง" };
    const before = await prismaUnscoped.staff.count({ where: { workshopId: f.workshopId } });
    const cases = [
      [{ ...base, name: " ", role: "MECHANIC", pin: "1234" }, "required"],
      [{ ...base, role: "MANAGER", email: "m@test.local", password: "long-enough-pw" }, "invalidRole"],
      [{ ...base, role: "OWNER", pin: "1234" }, "invalidRole"],
      [{ ...base, role: "MECHANIC", pin: "12345" }, "invalidPin"],
      [{ ...base, role: "STOREKEEPER" }, "invalidPin"],
      [{ ...base, role: "SALES", email: "not-an-email", password: "long-enough-pw" }, "invalidEmail"],
      [{ ...base, role: "CLERK", email: `${run}-x@test.local`, password: "short" }, "passwordTooShort"],
      [{ ...base, role: "CLERK", email: f.clerkA.email!, password: "long-enough-pw" }, "emailTaken"],
      [{ ...base, branchId: "no-such-branch", role: "MECHANIC", pin: "1234" }, "notFound"],
    ] as const;
    for (const [input, error] of cases) {
      expect(await createStaff(manager(), f.workshopId, input), error).toEqual({ ok: false, error });
    }
    // The taken email rolled its Staff row back too.
    expect(await prismaUnscoped.staff.count({ where: { workshopId: f.workshopId } })).toBe(before);
  });

  it("refuses a closed Branch", async () => {
    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: false } });
    expect(
      await createStaff(manager(), f.workshopId, {
        branchId: f.branchB.id,
        name: "x ตัวอย่าง",
        role: "MECHANIC",
        pin: "1234",
      }),
    ).toEqual({ ok: false, error: "branchClosed" });
    await prismaUnscoped.branch.update({ where: { id: f.branchB.id }, data: { active: true } });
  });

  it("a Clerk cannot add staff or touch a PIN", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    await expect(
      createStaff(clerk, f.workshopId, {
        branchId: f.branchA.id,
        name: "x ตัวอย่าง",
        role: "MECHANIC",
        pin: "1234",
      }),
    ).rejects.toThrow(AccessError);
    await expect(setPin(clerk, f.mechanicA.id, "1111")).rejects.toThrow(AccessError);
    await expect(setStaffActive(clerk, f.mechanicA.id, false)).rejects.toThrow(AccessError);
    expect(await signInWithPin(f.tabletA.token, f.mechanicA.id, TEST_PIN)).toMatchObject({ ok: true });
  });
});

describe("a Manager sets or resets a PIN", () => {
  it("the new PIN works, the old one stops, and a lock is cleared", async () => {
    await prismaUnscoped.staff.update({
      where: { id: f.storekeeperA.id },
      data: { pinFailedCount: 3, pinLockedUntil: new Date(Date.now() + 60_000) },
    });
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, TEST_PIN)).toMatchObject({
      reason: "locked",
    });

    expect(await setPin(manager(), f.storekeeperA.id, "5550")).toEqual({ ok: true });
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, "5550")).toMatchObject({ ok: true });
    expect(await signInWithPin(f.tabletA.token, f.storekeeperA.id, TEST_PIN)).toMatchObject({
      ok: false,
      reason: "wrong",
    });
    await setPin(manager(), f.storekeeperA.id, TEST_PIN);
  });

  it("refuses a malformed PIN, an unknown person, and a role that does not use one", async () => {
    expect(await setPin(manager(), f.mechanicA.id, "12")).toEqual({ ok: false, error: "invalidPin" });
    expect(await setPin(manager(), "no-such-person", "1234")).toEqual({ ok: false, error: "notFound" });
    expect(await setPin(manager(), f.clerkA.id, "1234")).toEqual({ ok: false, error: "notPinRole" });
  });

  it("a password reset works the same way for a Clerk", async () => {
    expect(await setPassword(manager(), f.clerkB.id, "short")).toEqual({
      ok: false,
      error: "passwordTooShort",
    });
    expect(await setPassword(manager(), f.mechanicA.id, "long-enough-pw")).toEqual({
      ok: false,
      error: "notFound",
    });
    expect(await setPassword(manager(), f.clerkB.id, "a-second-password")).toEqual({ ok: true });
    expect(await signInWithPassword(f.clerkB.email!, "a-second-password")).not.toBeNull();
    expect(await signInWithPassword(f.clerkB.email!, TEST_PASSWORD)).toBeNull();
  });

  it("deactivating someone stops both ways in; a Manager is not deactivated here", async () => {
    expect(await setStaffActive(manager(), f.mechanicB.id, false)).toEqual({ ok: true });
    expect(await signInWithPin(f.tabletB.token, f.mechanicB.id, TEST_PIN)).toMatchObject({ ok: false });
    expect(await setStaffActive(manager(), f.mechanicB.id, true)).toEqual({ ok: true });
    expect(await signInWithPin(f.tabletB.token, f.mechanicB.id, TEST_PIN)).toMatchObject({ ok: true });

    expect(await setStaffActive(manager(), f.manager.id, false)).toEqual({ ok: false, error: "notFound" });
    expect(await signInWithPassword(f.manager.email!, TEST_PASSWORD)).not.toBeNull();
  });
});

describe("setting a Tablet up", () => {
  it("a Clerk sets one up for their own Branch, and it then accepts that Branch's PINs", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    const paired = await pairTablet(
      clerk,
      { workshopId: f.workshopId, staffId: f.clerkA.id },
      f.branchA.id,
      "ชั้น 2",
    );
    expect(paired.ok).toBe(true);
    if (!paired.ok) return;
    const tablet = await resolveTablet(paired.token);
    expect(tablet).toMatchObject({ name: "ชั้น 2", branchId: f.branchA.id });
    // The database holds a hash of the secret, never the secret.
    const row = await prismaUnscoped.tablet.findUniqueOrThrow({ where: { id: tablet!.id } });
    expect(row.tokenHash).not.toBe(paired.token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    expect(await signInWithPin(paired.token, f.mechanicA.id, TEST_PIN)).toMatchObject({ ok: true });

    // Revoked, from any computer, it is an ordinary browser again.
    expect(await revokeTablet(manager(), tablet!.id)).toEqual({ ok: true });
    expect(await resolveTablet(paired.token)).toBeNull();
    expect(await revokeTablet(manager(), tablet!.id)).toEqual({ ok: false, error: "notFound" });
  });

  it("a Clerk cannot set one up for, or revoke one of, another Branch", async () => {
    const clerk = forStaff(f.actor(f.clerkA));
    expect(
      await pairTablet(clerk, { workshopId: f.workshopId, staffId: f.clerkA.id }, f.branchB.id, "x"),
    ).toEqual({ ok: false, error: "notFound" });
    expect(await revokeTablet(clerk, f.tabletB.id)).toEqual({ ok: false, error: "notFound" });
    expect(await resolveTablet(f.tabletB.token)).not.toBeNull();
  });

  it("a Mechanic, Storekeeper or Sales person cannot set one up at all", async () => {
    for (const who of [f.mechanicA, f.storekeeperA, f.salesA]) {
      await expect(
        pairTablet(
          forStaff(f.actor(who)),
          { workshopId: f.workshopId, staffId: who.id },
          f.branchA.id,
          "x",
        ),
        who.role,
      ).rejects.toThrow(AccessError);
    }
  });
});
