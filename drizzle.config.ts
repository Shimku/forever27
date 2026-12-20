import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL || "";
const postgres = /^postgres(ql)?:\/\//.test(url);

export default defineConfig({
  schema: postgres ? "./lib/db/schema-pg.ts" : "./lib/db/schema-sqlite.ts",
  out: "./drizzle",
  dialect: postgres ? "postgresql" : "sqlite",
  dbCredentials: postgres ? { url } : { url: "./data/forever27.db" },
});
