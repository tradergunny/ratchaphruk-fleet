import { readFileSync } from "node:fs";
import { prismaUnscoped } from "../lib/db";
import { formatReport, importCars, importerDb, ImportFileError, readCarsFile, readCarsTable } from "../lib/fleet-import";
import { readFirstSheet, XlsxReadError } from "../lib/read-xlsx";

/**
 * npm run fleet:import -- <cars.csv|cars.xlsx|cars.xlsm> [--workshop <id>] [--dry-run] [--list-day 2026-12-31]
 *                         (--made-up | --without-people | --on-this-machine | --permission-signed)
 *
 * Copies the workshop's list of cars, Cooperatives and Renters into the
 * database DATABASE_URL names (issue 22, lib/fleet-import.ts). The file is
 * CSV or the owner's own Excel list, whose first sheet is read; a macro in
 * it is never run. We run this; there is no upload screen (M9 Step 2).
 *
 * No real personal data goes in before the workshop signs the data
 * permission (issue 35), so the command makes you say which this is:
 * --made-up for invented data, --without-people for the real list with
 * every name, phone and contract date left unread (decision 45),
 * --on-this-machine for the real list with its people in a database on this
 * computer only (decision 49; refused when DATABASE_URL is not localhost),
 * and --permission-signed once it is signed.
 * --dry-run prints what would happen and writes nothing.
 * --list-day is the day the list was made, when that is not today.
 */

const USAGE =
  "usage: npm run fleet:import -- <cars.csv|cars.xlsx|cars.xlsm> [--workshop <id>] [--dry-run] [--list-day 2026-12-31] (--made-up | --without-people | --on-this-machine | --permission-signed)";
const VALUE_FLAGS = ["--workshop", "--list-day"];

/** Whether a database address is on this computer and nowhere else. */
function isLocalDatabase(url: string | undefined): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url ?? "").hostname);
  } catch {
    return false;
  }
}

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
  const path = args.find((arg, at) => !arg.startsWith("--") && !VALUE_FLAGS.includes(args[at - 1] ?? ""));
  if (!path) fail(USAGE);
  const said = ["--made-up", "--without-people", "--on-this-machine", "--permission-signed"].filter(flag);
  if (said.length !== 1) {
    fail(
      "Say what the file holds, once: --made-up for invented data, --without-people to leave every name and phone unread, --on-this-machine for real people in a database on this computer only, or --permission-signed once the workshop has signed the data permission (issue 35).\n" +
        USAGE,
    );
  }
  const withoutPeople = flag("--without-people");
  if (flag("--on-this-machine") && !isLocalDatabase(process.env.DATABASE_URL)) {
    fail(
      "--on-this-machine reads real people, so it only writes to a database on this computer (decision 49). DATABASE_URL names another host: nothing was imported.",
    );
  }

  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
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
    const file = /\.xls[xm]$/i.test(path)
      ? readCarsTable(readFirstSheet(bytes), { withoutPeople })
      : readCarsFile(bytes.toString("utf8"), { withoutPeople });
    const report = await importCars(importerDb(workshopId), workshopId, file, {
      dryRun: flag("--dry-run"),
      listDay: valueOf("--list-day"),
    });
    console.log(formatReport(report));
  } catch (error) {
    if (error instanceof ImportFileError || error instanceof XlsxReadError) fail(`nothing was imported: ${error.message}`);
    throw error;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prismaUnscoped.$disconnect());
