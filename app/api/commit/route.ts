import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { commitDraftToTile, getDraftForViewer, getTile, logEvent } from "@/lib/db/repo";
import { sanitizeText } from "@/lib/moderate";
import { hmac } from "@/lib/secret";
import {
  claimsForViewer,
  ensureVisitor,
  isAdminRequest,
  markTileUsed,
  quotaState,
  visitorCookie,
} from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json()) as {
    draftId?: string;
    x?: number;
    y?: number;
    handle?: string | null;
    authorName?: string | null;
    dedication?: string | null;
    fingerprint?: string | null;
  };

  const draftId = typeof body.draftId === "string" ? body.draftId.trim() : "";
  const x = Number(body.x);
  const y = Number(body.y);
  if (!draftId || !Number.isInteger(x) || !Number.isInteger(y)) {
    return NextResponse.json({ ok: false, error: "Missing draftId or coordinates." }, { status: 400 });
  }

  const visitor = await ensureVisitor(body.fingerprint);
  const admin = await isAdminRequest(req);
  const quota = await quotaState(visitor, admin);
  if (!quota.allowed) {
    const res = NextResponse.json(
      { ok: false, error: quota.reason || "You already locked in your forever tile.", existingTileId: quota.existingTileId },
      { status: 409 },
    );
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const draft = await getDraftForViewer(draftId, visitor.ipHash, visitor.id, admin);
  if (!draft) {
    const res = NextResponse.json({ ok: false, error: "Preview draft not found." }, { status: 404 });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const rawHandle = body.handle !== undefined ? body.handle : body.authorName !== undefined ? body.authorName : draft.handle;
  const rawDedication = body.dedication !== undefined ? body.dedication : draft.dedication;
  const handle = rawHandle ? sanitizeText(String(rawHandle).trim()).slice(0, 32) || null : null;
  const dedication = rawDedication ? sanitizeText(String(rawDedication).trim()).slice(0, 100) || null : null;

  const committed = await commitDraftToTile({
    draft,
    x,
    y,
    authorHash: hmac(visitor.id),
    handle,
    dedication,
    kind: admin ? "admin" : "visitor",
    visitorId: visitor.id,
    ipHash: visitor.ipHash,
  });

  if (!committed.ok) {
    const res = NextResponse.json({ ok: false, error: committed.error }, { status: 409 });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  if (!admin) await markTileUsed(visitor.id);
  await logEvent("placed", committed.tileId, { fromDraft: draft.id, engine: committed.engine });
  const [tile, viewer] = await Promise.all([
    getTile(committed.tileId, false),
    claimsForViewer(visitor.ipHash, visitor.id),
  ]);

  const res = NextResponse.json({ ok: true, tile, viewer });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
