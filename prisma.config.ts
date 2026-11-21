import { defineConfig } from "prisma/config";

// Prisma 7 CLI no longer auto-loads .env; Node's built-in loader covers it.
try {
  process.loadEnvFile();
} catch {
  // no .env (e.g. CI with real env vars) — fine
}

/**
 * The demo's hosted database goes to sleep when nobody uses it and takes a few
 * seconds to wake. Prisma gives up connecting after five, which once failed a
 * deploy at the migration step. Give CLI work (migrate, seed) thirty.
 */
function patient(url: string | undefined): string | undefined {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "30");
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // CLI work (migrate deploy, seed) must bypass a serverless pooler:
    // PgBouncer breaks DDL. Hosted Postgres (Neon etc.) provides a direct
    // ("unpooled") URL for exactly this; the runtime client keeps the
    // pooled DATABASE_URL. Locally the two collapse into one.
    url: patient(
      process.env.DIRECT_DATABASE_URL ??
        process.env.DATABASE_URL_UNPOOLED ??
        process.env.DATABASE_URL,
    )!,
    // Needed only when AUTHORING migrations (db:migrate:new). The local
    // `prisma dev` server is single-store: every database name maps to the
    // same data, so Prisma's default shadow database would collide with the
    // real one. `prisma dev` runs a dedicated shadow server one port up;
    // point SHADOW_DATABASE_URL at it (see .env.example).
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
  migrations: {
    path: "prisma/migrations",
    seed: "npx tsx prisma/seed.ts",
  },
});
