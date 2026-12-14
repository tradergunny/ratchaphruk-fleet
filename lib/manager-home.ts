import type { Actor } from "@/lib/access";
import { statusBoard } from "@/lib/car-status";
import { todayInput } from "@/lib/dates";
import {
  dailyOverview,
  overviewBranches,
  type DailyOverview,
} from "@/lib/overview";

/**
 * The Manager's home (DESIGN.md, The Manager's home; founder's choice,
 * 2026-12-09), read across every Branch at once: how is each Branch today
 * (the Daily Overview's four figures) and where are the cars (the status
 * board), with the Parts Requisitions still in the parts room or waiting for
 * a signature, which the home shows on their cars.
 *
 * Nothing is computed here that lib/overview.ts and lib/car-status.ts do not
 * already give: each Branch's figures are its Daily Overview for today, so
 * the home and a Branch's day always agree.
 */
export async function managerHome(manager: Actor, now: Date = new Date()) {
  const day = todayInput(now);
  const branches = await overviewBranches(manager);

  // One Branch after another: the local dev database mixes up simultaneous queries.
  const rows: { branch: (typeof branches)[number]; overview: DailyOverview }[] =
    [];
  for (const branch of branches) {
    rows.push({
      branch,
      overview: (await dailyOverview(manager, branch.id, day))!,
    });
  }
  const quiet = (o: DailyOverview) =>
    o.carsIn.length + o.carsDone.length + o.parts.length + o.waiting.length ===
    0;
  // A closed Branch is listed only while it still has something to show.
  const listed = rows.filter(
    (row) => row.branch.active || !quiet(row.overview),
  );

  const board = await statusBoard(manager, now);

  return {
    day,
    /** Still in the parts room or waiting for a signature, at every Branch, oldest first. */
    waiting: listed
      .flatMap((row) => row.overview.waiting)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    branches: listed.map(({ branch, overview }) => ({
      id: branch.id,
      name: branch.name,
      active: branch.active,
      carsIn: overview.carsIn.length,
      carsDone: overview.carsDone.length,
      waiting: overview.waiting.length,
      totalSatang: overview.totalSatang,
      unpriced: overview.unpriced,
    })),
    board,
  };
}

export type ManagerHome = Awaited<ReturnType<typeof managerHome>>;
