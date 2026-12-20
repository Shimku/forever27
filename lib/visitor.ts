import { cookies, headers } from "next/headers";
import { getDb } from "./db/client";
import { hmac, safeEqual, sign, unsign } from "./secret";
import { visitorId } from "./ids";
import type { ViewerState } from "./types";
import { paidCreditsForViewer } from "./db/repo";
import { freeMaxCells, stripeEnabled } from "./pricing";

export const VID_COOKIE = "fg_vid";
export const ADMIN_COOKIE = "fg_admin";

export const MAX_PERMANENT_TILES = 1;
export const MAX_PREVIEW_TRIES = 3;
export const MAX_TILES_PER_IP = MAX_PERMANENT_TILES;

export function ipFromHeaders(h: Headers) {
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "0.0.0.0";
  return h.get("x-real-ip") || "0.0.0.0";
}

export async function readVisitor() {
  const jar = await cookies();
  const raw = unsign(jar.get(VID_COOKIE)?.value);
  return raw;
}

export async function ensureVisitor(fingerprint?: string | null) {
  const db = await getDb();
  const h = await headers();
  const ipHash = hmac(ipFromHeaders(h));
  let id = await readVisitor();
  const now = Date.now();
  if (id) {
    const row = await db.get<{ id: string }>("SELECT id FROM visitors WHERE id = ?", [id]);
    if (row) {
      await db.run("UPDATE visitors SET last_seen = ?, ip_hash = COALESCE(ip_hash, ?), fingerprint_hash = COALESCE(fingerprint_hash, ?) WHERE id = ?", [
        now,
        ipHash,
        fingerprint ? hmac(fingerprint) : null,
        id,
      ]);
      return { id, ipHash, fingerprintHash: fingerprint ? hmac(fingerprint) : null, isNew: false };
    }
  }
  id = visitorId();
  const cookieSig = hmac(id);
  await db.run(
    "INSERT INTO visitors (id, cookie_sig, fingerprint_hash, ip_hash, tiles_used, created_at, last_seen) VALUES (?, ?, ?, ?, 0, ?, ?)",
    [id, cookieSig, fingerprint ? hmac(fingerprint) : null, ipHash, now, now],
  );
  return { id, ipHash, fingerprintHash: fingerprint ? hmac(fingerprint) : null, isNew: true, setCookie: sign(id) };
}

export function visitorCookie(value: string) {
  return {
    name: VID_COOKIE,
    value,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  };
}

export async function isAdminRequest(req?: Request) {
  const secret = process.env.ADMIN_SECRET;
  if (!secret) return false;
  const h = req ? req.headers : await headers();
  const header = h.get("x-admin-key");
  if (header && safeEqual(header, secret)) return true;
  if (req) {
    const url = new URL(req.url);
    const q = url.searchParams.get("key") || url.searchParams.get("admin");
    if (q && safeEqual(q, secret)) return true;
  }
  const jar = await cookies();
  const admin = unsign(jar.get(ADMIN_COOKIE)?.value);
  return admin === "admin";
}

export function adminCookie() {
  return {
    name: ADMIN_COOKIE,
    value: sign("admin"),
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  };
}

/**
 * Claims and preview tries currently used by the network (ip_hash) and, when
 * known, by this browser's visitor id. Counts live non-seed tiles through
 * author_hash, and counts all generated drafts in the drafts table.
 */
export async function claimsForViewer(ipHash: string, visitorIdOrNull: string | null): Promise<ViewerState> {
  const db = await getDb();
  const ids = new Set<string>();
  const rows = await db.all<{ id: string }>("SELECT id FROM visitors WHERE ip_hash = ?", [ipHash]);
  for (const r of rows) ids.add(r.id);
  if (visitorIdOrNull) ids.add(visitorIdOrNull);
  const hashes = [...ids].map((id) => hmac(id));
  let used = 0;
  if (hashes.length) {
    const marks = hashes.map(() => "?").join(", ");
    const row = await db.get<{ n: number }>(
      "SELECT COUNT(*) as n FROM tiles WHERE kind != 'seed' AND status != 'hidden' AND author_hash IN (" + marks + ")",
      hashes,
    );
    used = Number(row?.n ?? 0);
  }
  const claimsUsed = Math.max(0, used);

  let tries = 0;
  if (visitorIdOrNull) {
    const drow = await db.get<{ n: number }>(
      "SELECT COUNT(*) as n FROM drafts WHERE ip_hash = ? OR visitor_id = ?",
      [ipHash, visitorIdOrNull],
    );
    tries = Number(drow?.n ?? 0);
  } else {
    const drow = await db.get<{ n: number }>(
      "SELECT COUNT(*) as n FROM drafts WHERE ip_hash = ?",
      [ipHash],
    );
    tries = Number(drow?.n ?? 0);
  }
  const triesUsed = Math.max(0, tries);

  let paid = { tries: 0, claims: 0 };
  try {
    paid = await paidCreditsForViewer(ipHash, visitorIdOrNull);
  } catch {
    paid = { tries: 0, claims: 0 };
  }
  const claimsMax = MAX_PERMANENT_TILES + paid.claims;
  const triesMax = MAX_PREVIEW_TRIES + paid.tries;

  return {
    claimsUsed,
    claimsMax,
    claimsLeft: Math.max(0, claimsMax - claimsUsed),
    triesUsed,
    triesMax,
    triesLeft: Math.max(0, triesMax - triesUsed),
    freeMaxCells: freeMaxCells(),
    stripeEnabled: stripeEnabled(),
  };
}

/** Viewer identity (ipHash + optional visitor id) without creating a row. */
export async function currentViewerContext() {
  const h = await headers();
  const ipHash = hmac(ipFromHeaders(h));
  const id = await readVisitor();
  return { ipHash, visitorId: id };
}

/** Claims and preview tries for the current request without creating a visitor row. */
export async function viewerClaims(): Promise<ViewerState> {
  const { ipHash, visitorId: id } = await currentViewerContext();
  return claimsForViewer(ipHash, id);
}

export async function quotaState(visitor: { id: string; ipHash: string; fingerprintHash: string | null }, admin: boolean) {
  if (admin) return { allowed: true as const, reason: null, existingTileId: null as string | null };
  const claims = await claimsForViewer(visitor.ipHash, visitor.id);
  if (claims.claimsLeft <= 0) {
    const db = await getDb();
    const tile = await db.get<{ id: string }>(
      "SELECT id FROM tiles WHERE author_hash = ? AND kind != 'seed' AND status != 'hidden' ORDER BY created_at DESC LIMIT 1",
      [hmac(visitor.id)],
    );
    return {
      allowed: false as const,
      reason: "You already locked in your forever tile on this wall.",
      existingTileId: tile?.id ?? null,
    };
  }
  return { allowed: true as const, reason: null, existingTileId: null };
}

export async function previewQuotaState(visitor: { id: string; ipHash: string; fingerprintHash: string | null }, admin: boolean) {
  if (admin) return { allowed: true as const, reason: null, existingTileId: null as string | null };
  const claims = await claimsForViewer(visitor.ipHash, visitor.id);
  if (claims.claimsLeft <= 0 && !stripeEnabled()) {
    const db = await getDb();
    const tile = await db.get<{ id: string }>(
      "SELECT id FROM tiles WHERE author_hash = ? AND kind != 'seed' AND status != 'hidden' ORDER BY created_at DESC LIMIT 1",
      [hmac(visitor.id)],
    );
    return {
      allowed: false as const,
      reason: "You already locked in your forever tile on this wall.",
      existingTileId: tile?.id ?? null,
    };
  }
  if (claims.triesLeft <= 0) {
    return {
      allowed: false as const,
      reason: "You have used all " + claims.triesMax + " preview tries. Lock in one of your drafts.",
      existingTileId: null as string | null,
    };
  }
  return { allowed: true as const, reason: null, existingTileId: null };
}

export async function markTileUsed(id: string) {
  const db = await getDb();
  await db.run("UPDATE visitors SET tiles_used = tiles_used + 1, last_seen = ? WHERE id = ?", [Date.now(), id]);
}

export async function bumpRate(key: string, windowMs: number, limit: number) {
  const db = await getDb();
  const now = Date.now();
  return db.tx(async (tx) => {
    const row = await tx.get<{ window_start: number; count: number }>("SELECT window_start, count FROM rate_limits WHERE key = ?", [key]);
    if (!row || now - Number(row.window_start) > windowMs) {
      await tx.run(
        "INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1",
        [key, now],
      );
      return { ok: true, count: 1 };
    }
    if (row.count >= limit) return { ok: false, count: row.count };
    await tx.run("UPDATE rate_limits SET count = count + 1 WHERE key = ?", [key]);
    return { ok: true, count: row.count + 1 };
  });
}
