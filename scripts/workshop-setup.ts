import bcrypt from "bcryptjs";
import { prismaUnscoped } from "../lib/db";

/**
 * npm run workshop:setup -- --workshop <name> --branch <name> --manager-name <name> --manager-email <email>
 *
 * The first rows of a database that will hold a workshop's real data: its
 * Workshop, one Branch and one Manager who signs in with an email and the
 * password in SETUP_PASSWORD (10 characters or more). Nothing else: no demo
 * cars, people, Repair Types or parts, which is what `npm run db:seed` is
 * for. The Manager adds the rest in Settings, and the cars come from the
 * owner's list (`npm run fleet:import`).
 *
 * It refuses a database that already has a Workshop, so it can never be run
 * over the demo or over a workshop already set up.
 */

const USAGE =
  "usage: SETUP_PASSWORD=... npm run workshop:setup -- --workshop <name> --branch <name> --manager-name <name> --manager-email <email>";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const valueOf = (name: string) => {
    const at = args.indexOf(name);
    return at >= 0 ? (args[at + 1] ?? "").trim() : "";
  };
  const workshopName = valueOf("--workshop");
  const branchName = valueOf("--branch");
  const managerName = valueOf("--manager-name");
  const email = valueOf("--manager-email").toLowerCase();
  const password = process.env.SETUP_PASSWORD ?? "";
  if (!workshopName || !branchName || !managerName || !/^\S+@\S+\.\S+$/.test(email)) fail(USAGE);
  if (password.length < 10) fail(`SETUP_PASSWORD must be at least 10 characters.\n${USAGE}`);

  const already = await prismaUnscoped.workshop.count();
  if (already > 0) {
    fail("This database already has a Workshop. Nothing was changed: set up a real workshop only in an empty database.");
  }

  const workshop = await prismaUnscoped.workshop.create({ data: { name: workshopName } });
  const branch = await prismaUnscoped.branch.create({ data: { workshopId: workshop.id, name: branchName } });
  const staff = await prismaUnscoped.staff.create({
    data: { workshopId: workshop.id, branchId: null, name: managerName, role: "MANAGER" },
  });
  await prismaUnscoped.user.create({
    data: { workshopId: workshop.id, staffId: staff.id, email, passwordHash: await bcrypt.hash(password, 10) },
  });
  console.log(`Workshop: ${workshop.name} (${workshop.id})`);
  console.log(`Branch: ${branch.name}`);
  console.log(`Manager: ${managerName}, signs in as ${email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prismaUnscoped.$disconnect());
