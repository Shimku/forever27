import { integer, pgTable, text, bigint } from "drizzle-orm/pg-core";

export const tiles = pgTable("tiles", {
  id: text("id").primaryKey(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  w: integer("w").notNull(),
  h: integer("h").notNull(),
  prompt: text("prompt").notNull(),
  title: text("title").notNull(),
  aesthetic: text("aesthetic").notNull(),
  html: text("html").notNull(),
  status: text("status").notNull(),
  kind: text("kind").notNull(),
  authorHash: text("author_hash"),
  authorName: text("author_name"),
  dedication: text("dedication"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  upvotes: integer("upvotes").notNull().default(0),
  views: integer("views").notNull().default(0),
  demo: integer("demo").notNull().default(0),
  previewPng: text("preview_png"),
});

export const tileNotes = pgTable("tile_notes", {
  id: text("id").primaryKey(),
  tileId: text("tile_id").notNull(),
  author: text("author").notNull(),
  body: text("body").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  tileId: text("tile_id").notNull(),
  attempt: integer("attempt").notNull(),
  engine: text("engine").notNull(),
  sandboxId: text("sandbox_id"),
  snapshotId: text("snapshot_id"),
  bootMs: integer("boot_ms").notNull().default(0),
  runMs: integer("run_ms").notNull().default(0),
  totalMs: integer("total_ms").notNull().default(0),
  checks: text("checks").notNull(),
  log: text("log").notNull().default(""),
  passed: integer("passed").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const visitors = pgTable("visitors", {
  id: text("id").primaryKey(),
  cookieSig: text("cookie_sig").notNull(),
  fingerprintHash: text("fingerprint_hash"),
  ipHash: text("ip_hash"),
  tilesUsed: integer("tiles_used").notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
});

export const holds = pgTable("holds", {
  id: text("id").primaryKey(),
  visitorId: text("visitor_id").notNull(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  w: integer("w").notNull(),
  h: integer("h").notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
  count: integer("count").notNull().default(0),
});

export const spendLedger = pgTable("spend_ledger", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  units: text("units").notNull(),
  estUsd: text("est_usd").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const eventsLog = pgTable("events_log", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  tileId: text("tile_id"),
  meta: text("meta"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const upvotes = pgTable("upvotes", {
  visitorId: text("visitor_id").notNull(),
  tileId: text("tile_id").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const stripePayments = pgTable("stripe_payments", {
  sessionId: text("session_id").primaryKey(),
  visitorId: text("visitor_id").notNull(),
  ipHash: text("ip_hash").notNull(),
  kind: text("kind").notNull(),
  amountCents: integer("amount_cents").notNull(),
  extraTries: integer("extra_tries").notNull().default(0),
  extraClaims: integer("extra_claims").notNull().default(0),
  draftId: text("draft_id"),
  tileId: text("tile_id"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});
