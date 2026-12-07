import { Prisma } from "@/lib/generated/prisma/client";

/** True when the error is a unique-constraint violation (Prisma P2002). */
export function isUniqueViolation(error: unknown, column?: string): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }
  if (!column) return true;
  // P2002 meta.target: violated columns (string[]) or constraint name.
  const target = error.meta?.target;
  const named = Array.isArray(target) ? target.join(",") : String(target ?? "");
  return named.includes(column);
}

/**
 * True when Postgres refused the write with a check violation (23514): a
 * CHECK constraint, or a trigger that raises one, such as a closed Visit's
 * photos (prisma/migrations/*_visit_photos). Through the driver adapter it
 * arrives as the adapter's cause.
 */
export function isCheckViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const cause = (error.meta?.driverAdapterError as { cause?: { originalCode?: string; code?: string } } | undefined)?.cause;
  return cause?.originalCode === "23514" || cause?.code === "23514";
}
