import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const tiles = sqliteTable("tiles", {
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
  createdAt: integer("created_at").notNull(),
  upvotes: integer("upvotes").notNull().default(0),
  views: integer("views").notNull().default(0),
  demo: integer("demo").notNull().default(0),
  previewPng: text("preview_png"),
});

export const tileNotes = sqliteTable("tile_notes", {
  id: text("id").primaryKey(),
  tileId: text("tile_id").notNull(),
  author: text("author").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const verifications = sqliteTable("verifications", {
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
  createdAt: integer("created_at").notNull(),
});

export const visitors = sqliteTable("visitors", {
  id: text("id").primaryKey(),
  cookieSig: text("cookie_sig").notNull(),
  fingerprintHash: text("fingerprint_hash"),
  ipHash: text("ip_hash"),
  tilesUsed: integer("tiles_used").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  lastSeen: integer("last_seen").notNull(),
});

export const holds = sqliteTable("holds", {
  id: text("id").primaryKey(),
  visitorId: text("visitor_id").notNull(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  w: integer("w").notNull(),
  h: integer("h").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull().default(0),
});

export const spendLedger = sqliteTable("spend_ledger", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  units: text("units").notNull(),
  estUsd: text("est_usd").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const eventsLog = sqliteTable("events_log", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  tileId: text("tile_id"),
  meta: text("meta"),
  createdAt: integer("created_at").notNull(),
});

export const upvotes = sqliteTable("upvotes", {
  visitorId: text("visitor_id").notNull(),
  tileId: text("tile_id").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const stripePayments = sqliteTable("stripe_payments", {
  sessionId: text("session_id").primaryKey(),
  visitorId: text("visitor_id").notNull(),
  ipHash: text("ip_hash").notNull(),
  kind: text("kind").notNull(),
  amountCents: integer("amount_cents").notNull(),
  extraTries: integer("extra_tries").notNull().default(0),
  extraClaims: integer("extra_claims").notNull().default(0),
  draftId: text("draft_id"),
  tileId: text("tile_id"),
  createdAt: integer("created_at").notNull(),
});
