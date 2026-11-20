import bcrypt from "bcryptjs";
import { prismaUnscoped } from "../lib/db";

// Made-up data only. No real person's name, phone or LINE contact goes in
// before the workshop signs the data permission (decision 21, issue 35), so
// every name here is invented and says so.
//
// One Workshop with a Manager and a Clerk, so login works on a fresh clone.
// Idempotent: safe to re-run. Cars, Branches and the other roles are seeded
// by the issues that add them.

const WORKSHOP_NAME = "อู่ตัวอย่าง";

const USERS = [
  { email: "manager@demo.test", name: "สมศรี ตัวอย่าง", role: "MANAGER" as const },
  { email: "clerk@demo.test", name: "นิภา ตัวอย่าง", role: "CLERK" as const },
];

/** The password every seeded login gets on a local database. */
const LOCAL_PASSWORD = "demo1234";

function isLocalDatabase(): boolean {
  try {
    const host = new URL(process.env.DATABASE_URL ?? "").hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * On a hosted database the well-known local password is refused: anyone who
 * reads this file could sign in to the demo address. Set SEED_PASSWORD there.
 */
function seedPassword(): string {
  const fromEnv = process.env.SEED_PASSWORD;
  if (fromEnv) {
    if (fromEnv.length < 10) throw new Error("SEED_PASSWORD must be at least 10 characters");
    return fromEnv;
  }
  if (!isLocalDatabase()) {
    throw new Error(
      "Refusing to seed a hosted database with the local password. Set SEED_PASSWORD and run again.",
    );
  }
  return LOCAL_PASSWORD;
}

async function main() {
  const password = seedPassword();

  const workshop =
    (await prismaUnscoped.workshop.findFirst({ where: { name: WORKSHOP_NAME } })) ??
    (await prismaUnscoped.workshop.create({ data: { name: WORKSHOP_NAME } }));
  console.log(`workshop: ${workshop.name} (${workshop.id})`);

  for (const spec of USERS) {
    const existing = await prismaUnscoped.user.findUnique({ where: { email: spec.email } });
    if (existing) {
      // A stated SEED_PASSWORD is also how a demo login's password is reset.
      if (process.env.SEED_PASSWORD) {
        await prismaUnscoped.user.update({
          where: { id: existing.id },
          data: { passwordHash: await bcrypt.hash(password, 10) },
        });
        console.log(`user exists, password reset: ${spec.email}`);
      } else {
        console.log(`user exists: ${spec.email}`);
      }
      continue;
    }
    const staff = await prismaUnscoped.staff.create({
      data: { workshopId: workshop.id, name: spec.name },
    });
    await prismaUnscoped.user.create({
      data: {
        workshopId: workshop.id,
        staffId: staff.id,
        email: spec.email,
        passwordHash: await bcrypt.hash(password, 10),
        role: spec.role,
      },
    });
    console.log(`user created: ${spec.email} (${spec.role})`);
  }
}

main()
  .then(() => prismaUnscoped.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prismaUnscoped.$disconnect();
    process.exit(1);
  });
