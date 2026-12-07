import { readFileSync } from "node:fs";
import { prismaUnscoped } from "../lib/db";
import { formatReport, importCars, importerDb, ImportFileError, readCarsFile } from "../lib/fleet-import";

/**
 * npm run fleet:import -- <cars.csv> [--workshop <id>] [--dry-run] (--made-up | --permission-signed)
 *
 * Copies the workshop's list of cars, Cooperatives and Contract Holders into
 * the database DATABASE_URL names (issue 22, lib/fleet-import.ts). We run it;
 * there is no upload screen (M9 Step 2).
 *
 * No real personal data goes in before the workshop signs the data
 * permission (issue 35), so the command makes you say which this is:
 * --made-up for invented data, --permission-signed once it is signed.
 * --dry-run prints what would happen and writes nothing.
 */

const USAGE =
  "usage: npm run fleet:import -- <cars.csv> [--workshop <id>] [--dry-run] (--made-up | --permission-signed)";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.includes(name);
  const valueOf = (name: string) => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const path = args.find((arg, at) => !arg.startsWith("--") && args[at - 1] !== "--workshop");
  if (!path) fail(USAGE);
  if (flag("--made-up") === flag("--permission-signed")) {
    fail(
      "Say what the file holds: --made-up for invented data, or --permission-signed once the workshop has signed the data permission (issue 35).\n" +
        USAGE,
    );
  }

  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    fail(`cannot read ${path}: ${(error as Error).message}`);
  }

  let workshopId = valueOf("--workshop");
  if (!workshopId) {
    const workshops = await prismaUnscoped.workshop.findMany({ select: { id: true, name: true } });
    if (workshops.length !== 1) {
      fail(
        `there are ${workshops.length} Workshops; name one with --workshop:\n` +
          workshops.map((w) => `  ${w.id}  ${w.name}`).join("\n"),
      );
    }
    workshopId = workshops[0]!.id;
  }

  try {
    const file = readCarsFile(text);
    const report = await importCars(importerDb(workshopId), workshopId, file, { dryRun: flag("--dry-run") });
    console.log(formatReport(report));
  } catch (error) {
    if (error instanceof ImportFileError) fail(`nothing was imported: ${error.message}`);
    throw error;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prismaUnscoped.$disconnect());
