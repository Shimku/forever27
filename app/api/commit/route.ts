import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { commitDraftToTile, getDraftForViewer, getTile, logEvent, paidBigPlotForDraft, setStripePaymentTile } from "@/lib/db/repo";
import { sanitizeText } from "@/lib/moderate";
import { bigPlotCents, bigPlotMessage, EXTRA_PLOT_CENTS, freeMaxCells, stripeEnabled } from "@/lib/pricing";
import { hmac } from "@/lib/secret";
import {
  claimsForViewer,
  ensureVisitor,
  isAdminRequest,
  markTileUsed,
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
  const reply = (payload: Record<string, unknown>, status: number) => {
    const res = NextResponse.json(payload, { status });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  };

  const draft = await getDraftForViewer(draftId, visitor.ipHash, visitor.id, admin);
  if (!draft) {
    return reply({ ok: false, error: "Preview draft not found." }, 404);
  }

  const cells = Number(draft.w) * Number(draft.h);
  const freeCells = freeMaxCells();
  let paidBigSession: string | null = null;

  if (!admin) {
    if (cells > freeCells) {
      // Bigger plots are $1 per cell. Allow the commit only if this draft was already paid for.
      const paid = await paidBigPlotForDraft(draft.id, visitor.ipHash, visitor.id);
      if (!paid) {
        return reply(
          {
            ok: false,
            error: bigPlotMessage(cells),
            requiresPayment: true,
            kind: "big_plot",
            amountCents: bigPlotCents(Number(draft.w), Number(draft.h)),
            stripeEnabled: stripeEnabled(),
          },
          402,
        );
      }
      paidBigSession = paid.session_id;
    } else {
      const quota = await claimsForViewer(visitor.ipHash, visitor.id);
      if (quota.claimsLeft <= 0) {
        return reply(
          {
            ok: false,
            error: stripeEnabled()
              ? "You already locked in your free plot. Another plot up to 2x2 is $5."
              : "You already locked in your forever tile on this wall.",
            requiresPayment: stripeEnabled(),
            kind: "extra_plot",
            amountCents: EXTRA_PLOT_CENTS,
            stripeEnabled: stripeEnabled(),
          },
          stripeEnabled() ? 402 : 409,
        );
      }
    }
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
    return reply({ ok: false, error: committed.error }, 409);
  }

  if (paidBigSession) await setStripePaymentTile(paidBigSession, committed.tileId);
  if (!admin) await markTileUsed(visitor.id);
  await logEvent("placed", committed.tileId, { fromDraft: draft.id, engine: committed.engine, paid: Boolean(paidBigSession) });
  const [tile, viewer] = await Promise.all([
    getTile(committed.tileId, false),
    claimsForViewer(visitor.ipHash, visitor.id),
  ]);

  return reply({ ok: true, tile, viewer }, 200);
}
