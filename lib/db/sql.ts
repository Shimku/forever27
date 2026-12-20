export const SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS tiles (
  id TEXT PRIMARY KEY,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  title TEXT NOT NULL,
  aesthetic TEXT NOT NULL,
  html TEXT NOT NULL,
  status TEXT NOT NULL,
  kind TEXT NOT NULL,
  author_hash TEXT,
  author_name TEXT,
  dedication TEXT,
  created_at INTEGER NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  demo INTEGER NOT NULL DEFAULT 0,
  preview_png TEXT
);
CREATE TABLE IF NOT EXISTS tile_notes (
  id TEXT PRIMARY KEY,
  tile_id TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  tile_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  engine TEXT NOT NULL,
  sandbox_id TEXT,
  snapshot_id TEXT,
  boot_ms INTEGER NOT NULL DEFAULT 0,
  run_ms INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  checks TEXT NOT NULL,
  log TEXT NOT NULL DEFAULT '',
  passed INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY,
  cookie_sig TEXT NOT NULL,
  fingerprint_hash TEXT,
  ip_hash TEXT,
  tiles_used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS holds (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS spend_ledger (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  units TEXT NOT NULL,
  est_usd TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events_log (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  tile_id TEXT,
  meta TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS upvotes (
  visitor_id TEXT NOT NULL,
  tile_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (visitor_id, tile_id)
);
CREATE INDEX IF NOT EXISTS idx_tiles_status ON tiles(status);
CREATE INDEX IF NOT EXISTS idx_holds_exp ON holds(expires_at);
CREATE INDEX IF NOT EXISTS idx_ver_tile ON verifications(tile_id);
CREATE INDEX IF NOT EXISTS idx_notes_tile ON tile_notes(tile_id);
CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  aesthetic TEXT,
  handle TEXT,
  dedication TEXT,
  html TEXT NOT NULL,
  verification_json TEXT,
  preview_png TEXT,
  committed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_drafts_visitor ON drafts(visitor_id);
CREATE INDEX IF NOT EXISTS idx_drafts_ip ON drafts(ip_hash);
CREATE TABLE IF NOT EXISTS stripe_payments (
  session_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  extra_tries INTEGER NOT NULL DEFAULT 0,
  extra_claims INTEGER NOT NULL DEFAULT 0,
  draft_id TEXT,
  tile_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stripe_visitor ON stripe_payments(visitor_id);
CREATE INDEX IF NOT EXISTS idx_stripe_ip ON stripe_payments(ip_hash);
`;

export const PG_DDL = `
CREATE TABLE IF NOT EXISTS tiles (
  id TEXT PRIMARY KEY,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  title TEXT NOT NULL,
  aesthetic TEXT NOT NULL,
  html TEXT NOT NULL,
  status TEXT NOT NULL,
  kind TEXT NOT NULL,
  author_hash TEXT,
  author_name TEXT,
  dedication TEXT,
  created_at BIGINT NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  demo INTEGER NOT NULL DEFAULT 0,
  preview_png TEXT
);
ALTER TABLE tiles ADD COLUMN IF NOT EXISTS author_name TEXT;
ALTER TABLE tiles ADD COLUMN IF NOT EXISTS dedication TEXT;
CREATE TABLE IF NOT EXISTS tile_notes (
  id TEXT PRIMARY KEY,
  tile_id TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  tile_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  engine TEXT NOT NULL,
  sandbox_id TEXT,
  snapshot_id TEXT,
  boot_ms INTEGER NOT NULL DEFAULT 0,
  run_ms INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  checks TEXT NOT NULL,
  log TEXT NOT NULL DEFAULT '',
  passed INTEGER NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY,
  cookie_sig TEXT NOT NULL,
  fingerprint_hash TEXT,
  ip_hash TEXT,
  tiles_used INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  last_seen BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS holds (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start BIGINT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS spend_ledger (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  units TEXT NOT NULL,
  est_usd TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS events_log (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  tile_id TEXT,
  meta TEXT,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS upvotes (
  visitor_id TEXT NOT NULL,
  tile_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (visitor_id, tile_id)
);
CREATE INDEX IF NOT EXISTS idx_tiles_status ON tiles(status);
CREATE INDEX IF NOT EXISTS idx_holds_exp ON holds(expires_at);
CREATE INDEX IF NOT EXISTS idx_ver_tile ON verifications(tile_id);
CREATE INDEX IF NOT EXISTS idx_notes_tile ON tile_notes(tile_id);

CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  x INT NOT NULL,
  y INT NOT NULL,
  w INT NOT NULL,
  h INT NOT NULL,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  aesthetic TEXT,
  handle TEXT,
  dedication TEXT,
  html TEXT NOT NULL,
  verification_json TEXT,
  preview_png TEXT,
  committed INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS preview_png TEXT;
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS committed INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_drafts_visitor ON drafts(visitor_id);
CREATE INDEX IF NOT EXISTS idx_drafts_ip ON drafts(ip_hash);
CREATE TABLE IF NOT EXISTS stripe_payments (
  session_id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  extra_tries INTEGER NOT NULL DEFAULT 0,
  extra_claims INTEGER NOT NULL DEFAULT 0,
  draft_id TEXT,
  tile_id TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stripe_visitor ON stripe_payments(visitor_id);
CREATE INDEX IF NOT EXISTS idx_stripe_ip ON stripe_payments(ip_hash);
`;
