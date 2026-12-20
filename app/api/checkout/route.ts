import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { getDraftForViewer } from "@/lib/db/repo";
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
import { createCheckoutSession } from "@/lib/stripe";
import { bumpRate, ensureVisitor, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function siteOrigin(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return proto + "://" + host;
}

function clean(v: unknown, max: number) {
  if (v === undefined || v === null) return "";
  return sanitizeText(String(v).trim()).slice(0, max);
}

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json().catch(() => ({}))) as {
    kind?: string;
    draftId?: string;
    x?: number;
    y?: number;
    handle?: string | null;
    dedication?: string | null;
    fingerprint?: string | null;
  };
  const kind = body.kind as CheckoutKind;
  const visitor = await ensureVisitor(body.fingerprint);
  const reply = (payload: Record<string, unknown>, status: number) => {
    const res = NextResponse.json(payload, { status });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  };

  if (kind !== "tries_5" && kind !== "extra_plot" && kind !== "big_plot") {
    return reply({ ok: false, error: "Unknown checkout option." }, 400);
  }
  if (!stripeEnabled()) {
    return reply({ ok: false, error: "Checkout is not available right now." }, 503);
  }
  const limit = await bumpRate("checkout:" + visitor.ipHash, 60 * 60 * 1000, 30);
  if (!limit.ok) {
    return reply({ ok: false, error: "Too many checkout attempts. Try again in a bit." }, 429);
  }

  const metadata: Record<string, string> = {
    kind,
    visitorId: visitor.id,
    ipHash: visitor.ipHash,
  };
  let amountCents = 0;
  let name = "";
  let description = "";

  if (kind === "tries_5") {
    amountCents = TRIES_PACK_CENTS;
    name = "Forever27: 5 more preview tries";
    description = TRIES_PACK_TRIES + " extra preview tries on the Forever27 wall.";
  } else if (kind === "extra_plot") {
    amountCents = EXTRA_PLOT_CENTS;
    name = "Forever27: another plot up to 2x2";
    description = "One more permanent plot up to 2x2, plus " + EXTRA_PLOT_TRIES + " preview tries.";
    // When launched from the preview bar, lock this draft right after payment.
    if (typeof body.draftId === "string" && body.draftId.trim()) {
      const draft = await getDraftForViewer(body.draftId.trim(), visitor.ipHash, visitor.id, false);
      if (!draft) return reply({ ok: false, error: "Preview draft not found." }, 404);
      if (Number(draft.w) * Number(draft.h) > freeMaxCells()) {
        return reply({ ok: false, error: "This plot is bigger than 2x2 and costs $1 per cell." }, 400);
      }
      metadata.draftId = draft.id;
      metadata.lock = "1";
    }
  } else {
    const draftId = typeof body.draftId === "string" ? body.draftId.trim() : "";
    if (!draftId) return reply({ ok: false, error: "Missing draftId." }, 400);
    const draft = await getDraftForViewer(draftId, visitor.ipHash, visitor.id, false);
    if (!draft) return reply({ ok: false, error: "Preview draft not found." }, 404);
    const cells = Number(draft.w) * Number(draft.h);
    if (cells <= freeMaxCells()) {
      return reply({ ok: false, error: "Plots up to 2x2 do not cost $1 per cell." }, 400);
    }
    amountCents = bigPlotCents(Number(draft.w), Number(draft.h));
    name = "Forever27: " + draft.w + "x" + draft.h + " plot (" + cells + " cells)";
    description = "$1 per cell for a permanent " + draft.w + "x" + draft.h + " plot on the Forever27 wall.";
    metadata.draftId = draft.id;
    metadata.w = String(draft.w);
    metadata.h = String(draft.h);
    metadata.lock = "1";
  }

  if (metadata.lock === "1") {
    const x = Number(body.x);
    const y = Number(body.y);
    if (Number.isInteger(x) && Number.isInteger(y)) {
      metadata.x = String(x);
      metadata.y = String(y);
    }
    metadata.handle = clean(body.handle, 32);
    metadata.dedication = clean(body.dedication, 100);
  }

  const origin = siteOrigin(req);
  try {
    const session = await createCheckoutSession({
      name,
      description,
      amountCents,
      successUrl: origin + "/?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      cancelUrl: origin + "/?checkout=cancel",
      metadata,
    });
    if (!session.url) return reply({ ok: false, error: "Stripe did not return a checkout link." }, 502);
    return reply({ ok: true, url: session.url, sessionId: session.id, kind, amountCents }, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Checkout failed.";
    console.error("[checkout] session create failed:", msg);
    return reply({ ok: false, error: "Could not start checkout. Try again." }, 502);
  }
}
