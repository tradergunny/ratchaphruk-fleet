import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

// Base Prisma client. Application code must go through the tenant-guarded
// client (forWorkshop() in lib/tenant.ts). Direct, unscoped access is
// reserved for login (by global email, before a Workshop is known), the seed
// and tests.

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  return new PrismaClient({ adapter });
}

/** Unscoped client. Do not use for tenant-owned data: see forWorkshop(). */
export const prismaUnscoped = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prismaUnscoped;
}
