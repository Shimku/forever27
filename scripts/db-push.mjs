import { spawnSync } from "node:child_process";

const url = process.env.DATABASE_URL || "";
if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error("Set DATABASE_URL to a Postgres connection string before npm run db:push.");
  process.exit(1);
}

const result = spawnSync("npx", ["drizzle-kit", "push", "--force"], {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
