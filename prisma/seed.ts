import bcrypt from "bcryptjs";
import { prismaUnscoped } from "../lib/db";
import type { StaffRole } from "../lib/generated/prisma/enums";

// Made-up data only. No real person's name, phone or LINE contact goes in
// before the workshop signs the data permission (decision 21, issue 35), so
// every name here is invented and says so.
//
// One Workshop with two Branches and someone in every role, so each way of
// signing in can be tried on a fresh clone. Idempotent: safe to re-run. Cars
// and the rest are seeded by the issues that add them.

const WORKSHOP_NAME = "อู่ตัวอย่าง";

type SeedStaff = {
  name: string;
  role: StaffRole;
  /** Null for the Manager, who belongs to no Branch. */
  branch: string | null;
  /** Managers, Clerks and Sales sign in with this. */
  email?: string;
};

const BRANCHES = ["สาขา 1", "สาขา 2"];

const STAFF: SeedStaff[] = [
  { name: "สมศรี ตัวอย่าง", role: "MANAGER", branch: null, email: "manager@demo.test" },
  { name: "นิภา ตัวอย่าง", role: "CLERK", branch: "สาขา 1", email: "clerk@demo.test" },
  { name: "กานดา ตัวอย่าง", role: "SALES", branch: "สาขา 1", email: "sales@demo.test" },
  { name: "สมชาย ตัวอย่าง", role: "MECHANIC", branch: "สาขา 1" },
  { name: "วิชัย ตัวอย่าง", role: "MECHANIC", branch: "สาขา 1" },
  { name: "วิไล ตัวอย่าง", role: "STOREKEEPER", branch: "สาขา 1" },
  { name: "อรุณี ตัวอย่าง", role: "CLERK", branch: "สาขา 2", email: "clerk2@demo.test" },
  { name: "ประเสริฐ ตัวอย่าง", role: "MECHANIC", branch: "สาขา 2" },
  { name: "มาลี ตัวอย่าง", role: "STOREKEEPER", branch: "สาขา 2" },
];

/** What every seeded login and PIN gets on a local database. */
const LOCAL_PASSWORD = "demo1234";
const LOCAL_PIN = "1234";

function isLocalDatabase(): boolean {
  try {
    const host = new URL(process.env.DATABASE_URL ?? "").hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * On a hosted database the well-known local password and PIN are refused:
 * anyone who reads this file could sign in to the demo address. Set
 * SEED_PASSWORD and SEED_PIN there. Stating either one also RESETS it for the
 * seeded people who already exist.
 */
function seedSecrets() {
  const password = process.env.SEED_PASSWORD;
  const pin = process.env.SEED_PIN;
  if (password && password.length < 10) {
    throw new Error("SEED_PASSWORD must be at least 10 characters");
  }
  if (pin && !/^\d{4}$/.test(pin)) throw new Error("SEED_PIN must be 4 digits");
  if (!isLocalDatabase() && (!password || !pin)) {
    throw new Error(
      "Refusing to seed a hosted database with the local password or PIN. Set SEED_PASSWORD and SEED_PIN and run again.",
    );
  }
  return {
    password: password ?? LOCAL_PASSWORD,
    pin: pin ?? LOCAL_PIN,
    resetPassword: !!password,
    resetPin: !!pin,
  };
}

async function main() {
  const secrets = seedSecrets();

  const workshop =
    (await prismaUnscoped.workshop.findFirst({ where: { name: WORKSHOP_NAME } })) ??
    (await prismaUnscoped.workshop.create({ data: { name: WORKSHOP_NAME } }));
  console.log(`workshop: ${workshop.name} (${workshop.id})`);

  const branchIds = new Map<string, string>();
  for (const name of BRANCHES) {
    const branch = await prismaUnscoped.branch.upsert({
      where: { workshopId_name: { workshopId: workshop.id, name } },
      update: {},
      create: { workshopId: workshop.id, name },
    });
    branchIds.set(name, branch.id);
    console.log(`branch: ${name}`);
  }

  for (const spec of STAFF) {
    const branchId = spec.branch ? branchIds.get(spec.branch)! : null;
    const usesPin = !spec.email;

    // People are matched by login email, or by name for those with a PIN.
    const existing = spec.email
      ? (await prismaUnscoped.user.findUnique({ where: { email: spec.email }, select: { staff: true } }))
          ?.staff
      : await prismaUnscoped.staff.findFirst({
          where: { workshopId: workshop.id, name: spec.name, role: spec.role },
        });

    if (existing) {
      if (usesPin && (secrets.resetPin || !existing.pinHash)) {
        await prismaUnscoped.staff.update({
          where: { id: existing.id },
          data: {
            pinHash: await bcrypt.hash(secrets.pin, 10),
            pinSetAt: new Date(),
            pinFailedCount: 0,
            pinLockedUntil: null,
          },
        });
        console.log(`exists, PIN set: ${spec.name} (${spec.role})`);
      } else if (!usesPin && secrets.resetPassword) {
        await prismaUnscoped.user.update({
          where: { staffId: existing.id },
          data: { passwordHash: await bcrypt.hash(secrets.password, 10) },
        });
        console.log(`exists, password reset: ${spec.email}`);
      } else {
        console.log(`exists: ${spec.email ?? spec.name} (${spec.role})`);
      }
      continue;
    }

    const staff = await prismaUnscoped.staff.create({
      data: {
        workshopId: workshop.id,
        branchId,
        name: spec.name,
        role: spec.role,
        ...(usesPin
          ? { pinHash: await bcrypt.hash(secrets.pin, 10), pinSetAt: new Date() }
          : {}),
      },
    });
    if (spec.email) {
      await prismaUnscoped.user.create({
        data: {
          workshopId: workshop.id,
          staffId: staff.id,
          email: spec.email,
          passwordHash: await bcrypt.hash(secrets.password, 10),
        },
      });
    }
    console.log(`created: ${spec.email ?? spec.name} (${spec.role}, ${spec.branch ?? "all Branches"})`);
  }
}

main()
  .then(() => prismaUnscoped.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prismaUnscoped.$disconnect();
    process.exit(1);
  });
