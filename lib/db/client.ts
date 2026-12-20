import { mkdirSync } from "node:fs";
import path from "node:path";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as pgSchema from "./schema-pg";
import { PG_DDL, SQLITE_DDL } from "./sql";

export type Dialect = "sqlite" | "postgres";

export type SqlDb = {
  dialect: Dialect;
  drizzle: unknown;
  exec: (sql: string) => Promise<void>;
  all: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  get: <T>(sql: string, params?: unknown[]) => Promise<T | undefined>;
  run: (sql: string, params?: unknown[]) => Promise<void>;
  tx: <T>(fn: (db: SqlDb) => Promise<T>) => Promise<T>;
};

let ready: Promise<SqlDb> | null = null;

function toPg(sql: string) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export function isPostgresUrl(url = process.env.DATABASE_URL) {
  return Boolean(url && /^postgres(ql)?:\/\//.test(url));
}

async function sqliteDb(): Promise<SqlDb> {
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL must be a Postgres URL on Vercel.");
  }
  const { drizzle: drizzleSqlite } = await import("drizzle-orm/better-sqlite3");
  const sqliteSchema = await import("./schema-sqlite");
  const Database = (await import("better-sqlite3")).default;
  mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
  const file = process.env.SQLITE_PATH || path.join(process.cwd(), "data", "forever27.db");
  const raw = new Database(file);
  raw.pragma("journal_mode = WAL");
  raw.pragma("foreign_keys = ON");
  raw.exec(SQLITE_DDL);
  const cols = raw.prepare("PRAGMA table_info(tiles)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "author_name")) {
    raw.exec("ALTER TABLE tiles ADD COLUMN author_name TEXT");
  }
  if (!cols.some((c) => c.name === "dedication")) {
    raw.exec("ALTER TABLE tiles ADD COLUMN dedication TEXT");
  }
  const orm = drizzleSqlite(raw, { schema: sqliteSchema });

  const api: SqlDb = {
    dialect: "sqlite",
    drizzle: orm,
    exec: async (sql) => {
      raw.exec(sql);
    },
    all: async <T>(sql: string, params: unknown[] = []) => raw.prepare(sql).all(...params) as T[],
    get: async <T>(sql: string, params: unknown[] = []) => raw.prepare(sql).get(...params) as T | undefined,
    run: async (sql, params = []) => {
      raw.prepare(sql).run(...params);
    },
    tx: async (fn) => {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn(api);
        raw.exec("COMMIT");
        return result;
      } catch (err) {
        raw.exec("ROLLBACK");
        throw err;
      }
    },
  };
  return api;
}

async function postgresDb(url: string): Promise<SqlDb> {
  const sql = postgres(url, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 30,
    prepare: false,
    ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : "require",
    onnotice: () => {},
  });
  await sql.unsafe(PG_DDL);
  const orm = drizzlePg(sql, { schema: pgSchema });

  const make = (client: postgres.Sql | postgres.TransactionSql): SqlDb => ({
    dialect: "postgres",
    drizzle: orm,
    exec: async (q) => {
      await client.unsafe(q);
    },
    all: async <T>(q: string, params: unknown[] = []) => {
      const rows = await client.unsafe(toPg(q), params as never[]);
      return rows as unknown as T[];
    },
    get: async <T>(q: string, params: unknown[] = []) => {
      const rows = await client.unsafe(toPg(q), params as never[]);
      return (rows[0] as T | undefined) ?? undefined;
    },
    run: async (q, params = []) => {
      await client.unsafe(toPg(q), params as never[]);
    },
    tx: async (fn) => {
      return sql.begin(async (tx) => fn(make(tx))) as Promise<ReturnType<typeof fn> extends Promise<infer R> ? R : never>;
    },
  });

  return make(sql);
}

export function getDb() {
  if (!ready) {
    const url = process.env.DATABASE_URL;
    ready = isPostgresUrl(url) ? postgresDb(url!) : sqliteDb();
  }
  return ready;
}

export async function closeDb() {
  ready = null;
}
