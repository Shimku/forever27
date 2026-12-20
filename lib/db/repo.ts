import { getDb } from "./client";
import { nid } from "../ids";
import type { GridTile, PreviewDraft, TileDetail, TileKind, TileNote, TileStatus, VerificationRow, VerificationSummary, VerifyEngine } from "../types";
import { GRID_COLS, GRID_ROWS, HOLD_MS, TOTAL_PLAYABLE_CELLS } from "../types";

type TileRow = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  prompt: string;
  title: string;
  aesthetic: string;
  html: string;
  status: TileStatus;
  kind: TileKind;
  author_hash: string | null;
  author_name: string | null;
  dedication: string | null;
  created_at: number;
  upvotes: number;
  views: number;
  demo: number;
  preview_png: string | null;
};

type NoteRow = {
  id: string;
  tile_id: string;
  author: string;
  body: string;
  created_at: number;
};

type VerRow = {
  id: string;
  tile_id: string;
  attempt: number;
  engine: VerifyEngine;
  sandbox_id: string | null;
  snapshot_id: string | null;
  boot_ms: number;
  run_ms: number;
  total_ms: number;
  checks: string;
  log: string;
  passed: number;
  created_at: number;
};

function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function inBounds(x: number, y: number, w: number, h: number) {
  return x >= 0 && y >= 0 && w >= 1 && h >= 1 && w <= 5 && h <= 5 && x + w <= GRID_COLS && y + h <= GRID_ROWS;
}

function toVerificationSummary(v?: VerRow | null): VerificationSummary | null {
  if (!v) return null;
  return {
    engine: v.engine,
    sandboxId: v.sandbox_id,
    snapshotId: v.snapshot_id,
    bootMs: v.boot_ms,
    runMs: v.run_ms,
    passed: !!v.passed,
  };
}

function mapTile(row: TileRow, v?: VerRow | null): GridTile {
  return {
    id: row.id,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    title: row.title,
    aesthetic: row.aesthetic,
    status: row.status,
    kind: row.kind,
    upvotes: row.upvotes,
    views: row.views,
    demo: !!row.demo,
    createdAt: Number(row.created_at),
    authorName: row.author_name ?? null,
    dedication: row.dedication ?? null,
    engine: v?.engine ?? null,
    totalMs: v ? v.total_ms : null,
    verification: toVerificationSummary(v),
  };
}

function mapNote(row: NoteRow): TileNote {
  return {
    id: row.id,
    tileId: row.tile_id,
    author: row.author,
    body: row.body,
    createdAt: Number(row.created_at),
  };
}

function mapVer(row: VerRow): VerificationRow {
  let checks: VerificationRow["checks"] = {};
  try {
    checks = JSON.parse(row.checks);
  } catch {
    checks = {};
  }
  return {
    id: row.id,
    tileId: row.tile_id,
    attempt: row.attempt,
    engine: row.engine,
    sandboxId: row.sandbox_id,
    snapshotId: row.snapshot_id,
    bootMs: row.boot_ms,
    runMs: row.run_ms,
    totalMs: row.total_ms,
    checks,
    log: row.log,
    passed: !!row.passed,
    createdAt: Number(row.created_at),
  };
}

export async function expireHolds() {
  const db = await getDb();
  await db.run("DELETE FROM holds WHERE expires_at < ?", [Date.now()]);
}

export async function listVisibleTiles(since = 0): Promise<GridTile[]> {
  const db = await getDb();
  const rows = await db.all<TileRow>(
    "SELECT * FROM tiles WHERE status != 'hidden' AND created_at >= ? ORDER BY created_at ASC",
    [since],
  );
  const vers = await db.all<VerRow>(
    "SELECT v.* FROM verifications v INNER JOIN (SELECT tile_id, MAX(created_at) AS m FROM verifications GROUP BY tile_id) t ON v.tile_id = t.tile_id AND v.created_at = t.m",
  );
  const latest = new Map(vers.map((v) => [v.tile_id, v]));
  return rows.map((r) => mapTile(r, latest.get(r.id) ?? null));
}

export async function listAllTiles(): Promise<GridTile[]> {
  const db = await getDb();
  const rows = await db.all<TileRow>("SELECT * FROM tiles ORDER BY created_at ASC");
  return rows.map((r) => mapTile(r, null));
}

export async function listTileNotes(tileId: string): Promise<TileNote[]> {
  const db = await getDb();
  const rows = await db.all<NoteRow>(
    "SELECT * FROM tile_notes WHERE tile_id = ? ORDER BY created_at DESC LIMIT 60",
    [tileId],
  );
  return rows.map(mapNote);
}

export async function insertTileNote(tileId: string, author: string, body: string): Promise<TileNote> {
  const db = await getDb();
  const id = nid(12);
  const createdAt = Date.now();
  await db.run("INSERT INTO tile_notes (id, tile_id, author, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    tileId,
    author,
    body,
    createdAt,
  ]);
  return { id, tileId, author, body, createdAt };
}

export async function getTile(id: string, withHtml = true): Promise<TileDetail | null> {
  const db = await getDb();
  const row = await db.get<TileRow>("SELECT * FROM tiles WHERE id = ?", [id]);
  if (!row || row.status === "hidden") return null;
  const vers = await db.all<VerRow>("SELECT * FROM verifications WHERE tile_id = ? ORDER BY attempt ASC, created_at ASC", [id]);
  const notes = await listTileNotes(id);
  const last = vers[vers.length - 1];
  return {
    ...mapTile(row, last ?? null),
    prompt: row.prompt,
    html: withHtml ? row.html : "",
    previewPng: row.preview_png,
    verifications: vers.map(mapVer),
    notes,
  };
}

export async function getTileAdmin(id: string) {
  const db = await getDb();
  return db.get<TileRow>("SELECT * FROM tiles WHERE id = ?", [id]);
}

export async function occupiedRects() {
  const db = await getDb();
  await expireHolds();
  const tiles = await db.all<{ x: number; y: number; w: number; h: number; id: string }>(
    "SELECT id, x, y, w, h FROM tiles WHERE status != 'hidden'",
  );
  const holds = await db.all<{ x: number; y: number; w: number; h: number; id: string; visitor_id: string }>(
    "SELECT id, visitor_id, x, y, w, h FROM holds",
  );
  return { tiles, holds };
}

export async function plotFree(x: number, y: number, w: number, h: number, visitorId?: string, ignoreHoldId?: string) {
  if (!inBounds(x, y, w, h)) return false;
  const { tiles, holds } = await occupiedRects();
  if (tiles.some((t) => overlaps(x, y, w, h, t.x, t.y, t.w, t.h))) return false;
  if (
    holds.some(
      (hold) =>
        hold.id !== ignoreHoldId &&
        hold.visitor_id !== visitorId &&
        overlaps(x, y, w, h, hold.x, hold.y, hold.w, hold.h),
    )
  ) {
    return false;
  }
  return true;
}

export async function createHold(visitorId: string, x: number, y: number, w: number, h: number) {
  const db = await getDb();
  return db.tx(async (tx) => {
    await tx.run("DELETE FROM holds WHERE expires_at < ?", [Date.now()]);
    await tx.run("DELETE FROM holds WHERE visitor_id = ?", [visitorId]);
    const tiles = await tx.all<{ x: number; y: number; w: number; h: number }>(
      "SELECT x, y, w, h FROM tiles WHERE status != 'hidden'",
    );
    const holds = await tx.all<{ x: number; y: number; w: number; h: number; visitor_id: string }>(
      "SELECT visitor_id, x, y, w, h FROM holds",
    );
    if (!inBounds(x, y, w, h)) return null;
    if (tiles.some((t) => overlaps(x, y, w, h, t.x, t.y, t.w, t.h))) return null;
    if (holds.some((hold) => hold.visitor_id !== visitorId && overlaps(x, y, w, h, hold.x, hold.y, hold.w, hold.h))) {
      return null;
    }
    const id = nid(12);
    await tx.run("INSERT INTO holds (id, visitor_id, x, y, w, h, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
      id,
      visitorId,
      x,
      y,
      w,
      h,
      Date.now() + HOLD_MS,
    ]);
    return { id, expiresAt: Date.now() + HOLD_MS };
  });
}

export async function getHold(id: string, visitorId: string) {
  const db = await getDb();
  await expireHolds();
  return db.get<{ id: string; visitor_id: string; x: number; y: number; w: number; h: number; expires_at: number }>(
    "SELECT * FROM holds WHERE id = ? AND visitor_id = ?",
    [id, visitorId],
  );
}

export async function releaseHold(id: string) {
  const db = await getDb();
  await db.run("DELETE FROM holds WHERE id = ?", [id]);
}

export async function insertTile(tile: {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  prompt: string;
  title: string;
  aesthetic: string;
  html: string;
  status: TileStatus;
  kind: TileKind;
  authorHash: string | null;
  authorName?: string | null;
  dedication?: string | null;
  demo: boolean;
  previewPng?: string | null;
}) {
  const db = await getDb();
  await db.run(
    `INSERT INTO tiles (id, x, y, w, h, prompt, title, aesthetic, html, status, kind, author_hash, author_name, dedication, created_at, upvotes, views, demo, preview_png)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    [
      tile.id,
      tile.x,
      tile.y,
      tile.w,
      tile.h,
      tile.prompt,
      tile.title,
      tile.aesthetic,
      tile.html,
      tile.status,
      tile.kind,
      tile.authorHash,
      tile.authorName ?? null,
      tile.dedication ?? null,
      Date.now(),
      tile.demo ? 1 : 0,
      tile.previewPng ?? null,
    ],
  );
}

export async function insertVerification(row: {
  tileId: string;
  attempt: number;
  engine: VerifyEngine;
  sandboxId: string | null;
  snapshotId: string | null;
  bootMs: number;
  runMs: number;
  totalMs: number;
  checks: unknown;
  log: string;
  passed: boolean;
}) {
  const db = await getDb();
  const id = nid(12);
  await db.run(
    `INSERT INTO verifications (id, tile_id, attempt, engine, sandbox_id, snapshot_id, boot_ms, run_ms, total_ms, checks, log, passed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      row.tileId,
      row.attempt,
      row.engine,
      row.sandboxId,
      row.snapshotId,
      row.bootMs,
      row.runMs,
      row.totalMs,
      JSON.stringify(row.checks),
      row.log.slice(0, 8000),
      row.passed ? 1 : 0,
      Date.now(),
    ],
  );
  return id;
}

export async function updateTileStatus(id: string, status: TileStatus) {
  const db = await getDb();
  await db.run("UPDATE tiles SET status = ? WHERE id = ?", [status, id]);
}

export async function bumpViews(id: string) {
  const db = await getDb();
  await db.run("UPDATE tiles SET views = views + 1 WHERE id = ?", [id]);
}

export async function upvoteTile(tileId: string, visitorId: string) {
  const db = await getDb();
  return db.tx(async (tx) => {
    const existing = await tx.get("SELECT tile_id FROM upvotes WHERE visitor_id = ? AND tile_id = ?", [visitorId, tileId]);
    if (existing) {
      const row = await tx.get<{ upvotes: number }>("SELECT upvotes FROM tiles WHERE id = ?", [tileId]);
      return { upvotes: row?.upvotes ?? 0, already: true };
    }
    await tx.run("INSERT INTO upvotes (visitor_id, tile_id, created_at) VALUES (?, ?, ?)", [visitorId, tileId, Date.now()]);
    await tx.run("UPDATE tiles SET upvotes = upvotes + 1 WHERE id = ?", [tileId]);
    const row = await tx.get<{ upvotes: number }>("SELECT upvotes FROM tiles WHERE id = ?", [tileId]);
    return { upvotes: row?.upvotes ?? 0, already: false };
  });
}

export async function counts() {
  const db = await getDb();
  const tiles = await db.get<{ n: number }>("SELECT COUNT(*) as n FROM tiles WHERE status != 'hidden'");
  const cells = await db.get<{ n: number }>("SELECT COALESCE(SUM(w * h), 0) as n FROM tiles WHERE status != 'hidden'");
  const used = Number(cells?.n ?? 0);
  return {
    tiles: Number(tiles?.n ?? 0),
    cellsLeft: Math.max(0, TOTAL_PLAYABLE_CELLS - used),
    cellsUsed: used,
  };
}

export async function recentLuxor(limit = 8) {
  const db = await getDb();
  return db.all<{ sandbox_id: string; total_ms: number; boot_ms: number; run_ms: number; created_at: number; tile_id: string }>(
    "SELECT sandbox_id, total_ms, boot_ms, run_ms, created_at, tile_id FROM verifications WHERE engine = 'luxor' AND sandbox_id IS NOT NULL AND passed = 1 ORDER BY created_at DESC LIMIT ?",
    [limit],
  );
}

export async function logEvent(type: string, tileId: string | null, meta?: unknown) {
  const db = await getDb();
  await db.run("INSERT INTO events_log (id, type, tile_id, meta, created_at) VALUES (?, ?, ?, ?, ?)", [
    nid(12),
    type,
    tileId,
    meta ? JSON.stringify(meta) : null,
    Date.now(),
  ]);
}

export async function addSpend(kind: string, units: number, estUsd: number) {
  const db = await getDb();
  await db.run("INSERT INTO spend_ledger (id, kind, units, est_usd, created_at) VALUES (?, ?, ?, ?, ?)", [
    nid(12),
    kind,
    String(units),
    String(estUsd),
    Date.now(),
  ]);
}

export async function spendSince(since: number) {
  const db = await getDb();
  const row = await db.get<{ usd: number; n: number }>(
    "SELECT COALESCE(SUM(CAST(est_usd AS REAL)), 0) as usd, COUNT(*) as n FROM spend_ledger WHERE created_at >= ?",
    [since],
  );
  return { usd: Number(row?.usd ?? 0), n: Number(row?.n ?? 0) };
}

export async function tilesSince(since: number) {
  const db = await getDb();
  const row = await db.get<{ n: number }>("SELECT COUNT(*) as n FROM tiles WHERE kind != 'seed' AND created_at >= ?", [since]);
  return Number(row?.n ?? 0);
}

export async function ledgerRows(limit = 50) {
  const db = await getDb();
  return db.all("SELECT * FROM spend_ledger ORDER BY created_at DESC LIMIT ?", [limit]);
}

export async function seedCount() {
  const db = await getDb();
  const row = await db.get<{ n: number }>("SELECT COUNT(*) as n FROM tiles WHERE kind = 'seed'");
  return Number(row?.n ?? 0);
}


export type DraftRow = {
  id: string;
  visitor_id: string;
  ip_hash: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  prompt: string;
  aesthetic: string | null;
  handle: string | null;
  dedication: string | null;
  html: string;
  verification_json: string | null;
  preview_png: string | null;
  committed: number;
  created_at: string | Date;
};

type StoredVerification = {
  attempt?: number;
  engine: VerifyEngine;
  sandboxId: string | null;
  snapshotId: string | null;
  bootMs: number;
  runMs: number;
  totalMs: number;
  checks?: unknown;
  log?: string;
  passed: boolean;
  demo?: boolean;
};

function parseDraftVerification(raw: string | null): StoredVerification | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredVerification;
  } catch {
    return null;
  }
}

function mapDraft(row: DraftRow): PreviewDraft {
  const v = parseDraftVerification(row.verification_json);
  return {
    id: row.id,
    x: Number(row.x),
    y: Number(row.y),
    w: Number(row.w),
    h: Number(row.h),
    title: row.title,
    prompt: row.prompt,
    aesthetic: row.aesthetic ?? null,
    handle: row.handle ?? null,
    dedication: row.dedication ?? null,
    html: row.html,
    verification: v
      ? {
          engine: v.engine,
          sandboxId: v.sandboxId ?? null,
          snapshotId: v.snapshotId ?? null,
          bootMs: Number(v.bootMs ?? 0),
          runMs: Number(v.runMs ?? 0),
          passed: !!v.passed,
        }
      : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export async function insertDraft(input: {
  id: string;
  visitorId: string;
  ipHash: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  prompt: string;
  aesthetic: string | null;
  handle: string | null;
  dedication: string | null;
  html: string;
  verificationJson: string | null;
  previewPng?: string | null;
}): Promise<PreviewDraft> {
  const db = await getDb();
  await db.run(
    `INSERT INTO drafts (id, visitor_id, ip_hash, x, y, w, h, title, prompt, aesthetic, handle, dedication, html, verification_json, preview_png, committed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [
      input.id,
      input.visitorId,
      input.ipHash,
      input.x,
      input.y,
      input.w,
      input.h,
      input.title,
      input.prompt,
      input.aesthetic,
      input.handle,
      input.dedication,
      input.html,
      input.verificationJson,
      input.previewPng ?? null,
    ],
  );
  const row = await db.get<DraftRow>("SELECT * FROM drafts WHERE id = ?", [input.id]);
  if (row) return mapDraft(row);
  return mapDraft({
    id: input.id,
    visitor_id: input.visitorId,
    ip_hash: input.ipHash,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
    title: input.title,
    prompt: input.prompt,
    aesthetic: input.aesthetic,
    handle: input.handle,
    dedication: input.dedication,
    html: input.html,
    verification_json: input.verificationJson,
    preview_png: input.previewPng ?? null,
    committed: 0,
    created_at: new Date().toISOString(),
  });
}

export async function listViewerDrafts(ipHash: string, visitorIdOrNull: string | null): Promise<PreviewDraft[]> {
  const db = await getDb();
  let rows: DraftRow[];
  if (visitorIdOrNull) {
    rows = await db.all<DraftRow>(
      "SELECT * FROM drafts WHERE committed = 0 AND (ip_hash = ? OR visitor_id = ?) ORDER BY created_at ASC",
      [ipHash, visitorIdOrNull],
    );
  } else {
    rows = await db.all<DraftRow>(
      "SELECT * FROM drafts WHERE committed = 0 AND ip_hash = ? ORDER BY created_at ASC",
      [ipHash],
    );
  }
  return rows.map(mapDraft);
}

export async function getDraftForViewer(draftId: string, ipHash: string, visitorId: string, admin = false): Promise<DraftRow | undefined> {
  const db = await getDb();
  if (admin) {
    return db.get<DraftRow>("SELECT * FROM drafts WHERE id = ? AND committed = 0", [draftId]);
  }
  return db.get<DraftRow>(
    "SELECT * FROM drafts WHERE id = ? AND committed = 0 AND (visitor_id = ? OR ip_hash = ?)",
    [draftId, visitorId, ipHash],
  );
}

export async function commitDraftToTile(input: {
  draft: DraftRow;
  x: number;
  y: number;
  authorHash: string;
  handle: string | null;
  dedication: string | null;
  kind: TileKind;
  visitorId: string;
  ipHash: string;
}) {
  const { draft, x, y } = input;
  if (!inBounds(x, y, draft.w, draft.h)) {
    return { ok: false as const, error: "That plot is outside the wall." };
  }
  const db = await getDb();
  const ver = parseDraftVerification(draft.verification_json);
  const tileId = nid(10);
  const now = Date.now();
  const status: TileStatus = ver?.engine === "luxor" ? "verified" : "unverified_local";

  return db.tx(async (tx) => {
    const existing = await tx.all<{ x: number; y: number; w: number; h: number }>(
      "SELECT x, y, w, h FROM tiles WHERE status != 'hidden'",
    );
    if (existing.some((t) => overlaps(x, y, draft.w, draft.h, t.x, t.y, t.w, t.h))) {
      return { ok: false as const, error: "That plot is occupied. Move your preview to an open spot." };
    }
    await tx.run(
      `INSERT INTO tiles (id, x, y, w, h, prompt, title, aesthetic, html, status, kind, author_hash, author_name, dedication, created_at, upvotes, views, demo, preview_png)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [
        tileId,
        x,
        y,
        draft.w,
        draft.h,
        draft.prompt,
        draft.title,
        draft.aesthetic || "swiss",
        draft.html,
        status,
        input.kind,
        input.authorHash,
        input.handle,
        input.dedication,
        now,
        ver?.demo ? 1 : 0,
        draft.preview_png ?? null,
      ],
    );
    if (ver) {
      await tx.run(
        `INSERT INTO verifications (id, tile_id, attempt, engine, sandbox_id, snapshot_id, boot_ms, run_ms, total_ms, checks, log, passed, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nid(12),
          tileId,
          ver.attempt ?? 1,
          ver.engine,
          ver.sandboxId ?? null,
          ver.snapshotId ?? null,
          Number(ver.bootMs ?? 0),
          Number(ver.runMs ?? 0),
          Number(ver.totalMs ?? 0),
          JSON.stringify(ver.checks ?? {}),
          String(ver.log ?? "").slice(0, 8000),
          ver.passed ? 1 : 0,
          now,
        ],
      );
    }
    await tx.run("UPDATE drafts SET committed = 1 WHERE visitor_id = ? OR ip_hash = ?", [
      input.visitorId,
      input.ipHash,
    ]);
    return {
      ok: true as const,
      tileId,
      status,
      engine: ver?.engine ?? null,
      totalMs: ver ? Number(ver.totalMs ?? 0) : null,
      sandboxId: ver?.sandboxId ?? null,
    };
  });
}

export type StripePaymentRow = {
  session_id: string;
  visitor_id: string;
  ip_hash: string;
  kind: string;
  amount_cents: number;
  extra_tries: number;
  extra_claims: number;
  draft_id: string | null;
  tile_id: string | null;
  created_at: number;
};

export async function getStripePayment(sessionId: string): Promise<StripePaymentRow | undefined> {
  const db = await getDb();
  return db.get<StripePaymentRow>("SELECT * FROM stripe_payments WHERE session_id = ?", [sessionId]);
}

/** Insert a fulfilled payment once. Returns true when this call inserted the row. */
export async function insertStripePaymentOnce(row: {
  sessionId: string;
  visitorId: string;
  ipHash: string;
  kind: string;
  amountCents: number;
  extraTries: number;
  extraClaims: number;
  draftId: string | null;
}): Promise<boolean> {
  const db = await getDb();
  const before = await getStripePayment(row.sessionId);
  if (before) return false;
  const inserted = await db.all<{ session_id: string }>(
    `INSERT INTO stripe_payments (session_id, visitor_id, ip_hash, kind, amount_cents, extra_tries, extra_claims, draft_id, tile_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(session_id) DO NOTHING
     RETURNING session_id`,
    [row.sessionId, row.visitorId, row.ipHash, row.kind, row.amountCents, row.extraTries, row.extraClaims, row.draftId, Date.now()],
  );
  return inserted.length > 0;
}

export async function setStripePaymentTile(sessionId: string, tileId: string) {
  const db = await getDb();
  await db.run("UPDATE stripe_payments SET tile_id = ? WHERE session_id = ? AND tile_id IS NULL", [tileId, sessionId]);
}

/** Paid big plot sessions for this viewer whose draft has not been locked yet. */
export async function paidBigPlotForDraft(draftId: string, ipHash: string, visitorId: string): Promise<StripePaymentRow | undefined> {
  const db = await getDb();
  return db.get<StripePaymentRow>(
    "SELECT * FROM stripe_payments WHERE kind = 'big_plot' AND draft_id = ? AND tile_id IS NULL AND (visitor_id = ? OR ip_hash = ?) ORDER BY created_at ASC LIMIT 1",
    [draftId, visitorId, ipHash],
  );
}

/** A draft by id regardless of committed flag, scoped to the viewer unless admin. */
export async function getDraftAnyState(draftId: string, ipHash: string, visitorId: string, admin = false): Promise<DraftRow | undefined> {
  const db = await getDb();
  if (admin) return db.get<DraftRow>("SELECT * FROM drafts WHERE id = ?", [draftId]);
  return db.get<DraftRow>("SELECT * FROM drafts WHERE id = ? AND (visitor_id = ? OR ip_hash = ?)", [draftId, visitorId, ipHash]);
}

export async function paidCreditsForViewer(ipHash: string, visitorIdOrNull: string | null): Promise<{ tries: number; claims: number }> {
  const db = await getDb();
  const row = visitorIdOrNull
    ? await db.get<{ t: number; c: number }>(
        "SELECT COALESCE(SUM(extra_tries), 0) as t, COALESCE(SUM(extra_claims), 0) as c FROM stripe_payments WHERE visitor_id = ? OR ip_hash = ?",
        [visitorIdOrNull, ipHash],
      )
    : await db.get<{ t: number; c: number }>(
        "SELECT COALESCE(SUM(extra_tries), 0) as t, COALESCE(SUM(extra_claims), 0) as c FROM stripe_payments WHERE ip_hash = ?",
        [ipHash],
      );
  return { tries: Number(row?.t ?? 0), claims: Number(row?.c ?? 0) };
}
