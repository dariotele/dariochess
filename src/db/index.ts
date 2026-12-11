import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * The database connection is created lazily, on first use at request time.
 *
 * Why: `next build` imports every route module while collecting page data. Build
 * environments (e.g. Railway) may not expose DATABASE_URL at that stage, and throwing at
 * import time aborted the whole build ("Failed to collect page data for /api/auth/logout").
 * A missing DATABASE_URL is still a hard error: it is raised the first time a query is
 * actually executed, so a misconfigured server never silently runs without a database.
 */

const globalForDb = globalThis as typeof globalThis & {
  __gambitPgPool?: Pool;
  __gambitDb?: NodePgDatabase;
};

function getPool(): Pool {
  if (globalForDb.__gambitPgPool) return globalForDb.__gambitPgPool;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required (set it in your environment / Railway service variables)");
  }
  const pool = new Pool({
    connectionString: databaseUrl,
    // Managed Postgres (Supabase, Neon, ...) needs TLS. Set DATABASE_SSL=true there.
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    max: process.env.VERCEL ? 5 : 10,
  });
  globalForDb.__gambitPgPool = pool;
  return pool;
}

function getDb(): NodePgDatabase {
  if (!globalForDb.__gambitDb) globalForDb.__gambitDb = drizzle(getPool());
  return globalForDb.__gambitDb;
}

/** Drop-in replacement for the former eager `db` export; resolves the real client on first property access. */
export const db: NodePgDatabase = new Proxy({} as NodePgDatabase, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
