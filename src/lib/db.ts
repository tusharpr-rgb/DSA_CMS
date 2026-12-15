import { Pool } from "pg";
import { executeJsonQuery } from "./json-mock-db";

declare global {
  // eslint-disable-next-line no-var
  var msiPool: Pool | undefined;
}

export function database(): any {
  if (!global.msiPool && process.env.DATABASE_URL) {
    try {
      global.msiPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 2_000,
        ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined,
      });
    } catch {
      // Ignore pool creation failure
    }
  }

  const pool = global.msiPool;

  return {
    query: async (text: string, params?: any[]) => {
      if (!pool) return executeJsonQuery(text, params);
      try {
        return await pool.query(text, params);
      } catch (err) {
        console.warn("PostgreSQL query failed, falling back to JSON mock DB:", err);
        return executeJsonQuery(text, params);
      }
    },
    connect: async () => {
      if (!pool) {
        return {
          query: async (text: string, params?: any[]) => executeJsonQuery(text, params),
          release: () => {}
        };
      }
      try {
        const client = await pool.connect();
        return {
          query: (text: string, params?: any[]) => client.query(text, params),
          release: () => client.release()
        };
      } catch (err) {
        console.warn("PostgreSQL connect failed, falling back to JSON mock DB client:", err);
        return {
          query: async (text: string, params?: any[]) => executeJsonQuery(text, params),
          release: () => {}
        };
      }
    },
    end: async () => pool?.end()
  };
}
