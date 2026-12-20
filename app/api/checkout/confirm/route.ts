import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import {
  commitDraftToTile,
  getDraftAnyState,
  getStripePayment,
  getTile,
  insertStripePaymentOnce,
  logEvent,
  setStripePaymentTile,
} from "@/lib/db/repo";
import { sanitizeText } from "@/lib/moderate";
import {
  bigPlotCents,
  EXTRA_PLOT_CENTS,
  EXTRA_PLOT_TRIES,
  freeMaxCells,
  stripeEnabled,
  TRIES_PACK_CENTS,
  TRIES_PACK_TRIES,
  type CheckoutKind,
} from "@/lib/pricing";
import { hmac } from "@/lib/secret";
import { retrieveCheckoutSession } from "@/lib/stripe";
import { claimsForViewer, ensureVisitor, markTileUsed, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json().catch(() => ({}))) as { sessionId?: string; session_id?: string; fingerprint?: string | null };
  const sessionId = String(body.sessionId || body.session_id || "").trim();
  const visitor = await ensureVisitor(body.fingerprint);
  const reply = (payload: Record<string, unknown>, status: number) => {
    const res = NextResponse.json(payload, { status });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  };

  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    return reply({ ok: false, error: "Missing checkout session." }, 400);
  }
  if (!stripeEnabled()) {
    return reply({ ok: false, error: "Checkout is not available right now." }, 503);
  }

  let session;
  try {
    session = await retrieveCheckoutSession(sessionId);
  } catch (err) {
    console.error("[checkout] retrieve failed:", err instanceof Error ? err.message : "unknown");
    return reply({ ok: false, error: "Could not verify this payment with Stripe." }, 502);
  }

  const meta = session.metadata || {};
  const kind = meta.kind as CheckoutKind;
  if (kind !== "tries_5" && kind !== "extra_plot" && kind !== "big_plot") {
    return reply({ ok: false, error: "This checkout session is not a Forever27 purchase." }, 400);
  }
  // Only the buyer (same browser or same network) can fulfil a session.
  if (meta.visitorId !== visitor.id && meta.ipHash !== visitor.ipHash) {
    return reply({ ok: false, error: "This checkout belongs to a different browser." }, 403);
  }
  if (session.payment_status !== "paid") {
    return reply({ ok: false, error: "Payment is not complete yet.", paymentStatus: session.payment_status }, 402);
  }

  const draftId = meta.draftId || null;
  let draft = draftId ? await getDraftAnyState(draftId, meta.ipHash || visitor.ipHash, meta.visitorId || visitor.id, false) : undefined;
  if (draftId && !draft) draft = await getDraftAnyState(draftId, visitor.ipHash, visitor.id, false);

  let amountCents = TRIES_PACK_CENTS;
  let extraTries = TRIES_PACK_TRIES;
  let extraClaims = 0;
  if (kind === "extra_plot") {
    amountCents = EXTRA_PLOT_CENTS;
    extraTries = EXTRA_PLOT_TRIES;
    extraClaims = 1;
  } else if (kind === "big_plot") {
    if (!draft) return reply({ ok: false, error: "The paid preview could not be found." }, 404);
    amountCents = bigPlotCents(Number(draft.w), Number(draft.h));
    extraTries = 0;
    // A paid big plot adds its own claim so it never eats the free plot.
    extraClaims = 1;
  }
  if (session.currency && session.currency !== "usd") {
    return reply({ ok: false, error: "Unexpected payment currency." }, 400);
  }
  if (typeof session.amount_total === "number" && session.amount_total < amountCents) {
    return reply({ ok: false, error: "Payment amount does not match this purchase." }, 400);
  }

  const inserted = await insertStripePaymentOnce({
    sessionId,
    visitorId: meta.visitorId || visitor.id,
    ipHash: meta.ipHash || visitor.ipHash,
    kind,
    amountCents,
    extraTries,
    extraClaims,
    draftId,
  });

  const wantsLock = meta.lock === "1" && Boolean(draftId) && (kind === "big_plot" || kind === "extra_plot");
  let tileId: string | null = null;
  let lockError: string | null = null;

  const existing = await getStripePayment(sessionId);
  if (existing?.tile_id) {
    tileId = existing.tile_id;
  } else if (wantsLock && draft) {
    const x = Number.isInteger(Number(meta.x)) && meta.x !== undefined && meta.x !== "" ? Number(meta.x) : Number(draft.x);
    const y = Number.isInteger(Number(meta.y)) && meta.y !== undefined && meta.y !== "" ? Number(meta.y) : Number(draft.y);
    const cells = Number(draft.w) * Number(draft.h);
    const viewerNow = await claimsForViewer(visitor.ipHash, visitor.id);
    const sizeOk = kind === "big_plot" ? cells > freeMaxCells() : cells <= freeMaxCells();
    if (Number(draft.committed) === 1) {
      // This draft was already locked in earlier. Never insert it twice.
      lockError = null;
    } else if (!sizeOk) {
      lockError = "This preview size does not match the purchase.";
    } else if (kind === "extra_plot" && viewerNow.claimsLeft <= 0) {
      lockError = "No plot claim left.";
    } else {
      const handle = meta.handle ? sanitizeText(meta.handle).slice(0, 32) || null : draft.handle;
      const dedication = meta.dedication ? sanitizeText(meta.dedication).slice(0, 100) || null : draft.dedication;
      const committed = await commitDraftToTile({
        draft,
        x,
        y,
        authorHash: hmac(meta.visitorId || visitor.id),
        handle,
        dedication,
        kind: "visitor",
        visitorId: draft.visitor_id,
        ipHash: draft.ip_hash,
      });
      if (committed.ok) {
        tileId = committed.tileId;
        await setStripePaymentTile(sessionId, tileId);
        await markTileUsed(meta.visitorId || visitor.id);
        await logEvent("placed", tileId, { fromDraft: draft.id, paid: kind, session: sessionId.slice(0, 24) });
      } else if (Number(draft.committed) === 1) {
        // Already locked earlier (for example a repeated confirm). Nothing to do.
        lockError = null;
      } else {
        lockError = committed.error;
      }
    }
  }

  if (inserted) {
    await logEvent("stripe_paid", tileId, { kind, amountCents, session: sessionId.slice(0, 24) });
  }

  const [viewer, tile] = await Promise.all([
    claimsForViewer(visitor.ipHash, visitor.id),
    tileId ? getTile(tileId, false) : Promise.resolve(null),
  ]);

  return reply(
    {
      ok: true,
      alreadyFulfilled: !inserted,
      kind,
      tile,
      tileId,
      lockError,
      draftId,
      viewer,
    },
    200,
  );
}
