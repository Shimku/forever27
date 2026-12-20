import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { runPreview } from "@/lib/pipeline";
import {
  bumpRate,
  ensureVisitor,
  ipFromHeaders,
  isAdminRequest,
  previewQuotaState,
  visitorCookie,
} from "@/lib/visitor";
import { hmac } from "@/lib/secret";
import { inBounds } from "@/lib/db/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json()) as {
    prompt: string;
    x: number;
    y: number;
    w: number;
    h: number;
    aesthetic?: string;
    styleHint?: string;
    authorName?: string;
    handle?: string;
    dedication?: string;
    fingerprint?: string;
    holdId?: string;
  };

  const x = Number(body.x);
  const y = Number(body.y);
  const w = Number(body.w);
  const h = Number(body.h);
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(w) || !Number.isInteger(h) || !inBounds(x, y, w, h)) {
    return NextResponse.json({ ok: false, error: "Invalid plot dimensions." }, { status: 400 });
  }
  if (!body.prompt || typeof body.prompt !== "string" || !body.prompt.trim()) {
    return NextResponse.json({ ok: false, error: "Write a prompt first." }, { status: 400 });
  }

  const visitor = await ensureVisitor(body.fingerprint);
  const admin = await isAdminRequest(req);
  const ipKey = "ip:preview:" + hmac(ipFromHeaders(req.headers));
  const ipLimit = await bumpRate(ipKey, 60 * 60 * 1000, 12);
  const globalLimit = await bumpRate("global:hour", 60 * 60 * 1000, 90);
  if ((!ipLimit.ok || !globalLimit.ok) && !admin) {
    const res = NextResponse.json({ ok: false, error: "The studio is resting. Back soon." }, { status: 429 });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const quota = await previewQuotaState(visitor, admin);
  if (!quota.allowed) {
    const res = NextResponse.json(
      { ok: false, error: quota.reason || "No preview tries remaining.", existingTileId: quota.existingTileId },
      { status: 409 },
    );
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const wantsStream = (req.headers.get("accept") || "").includes("application/x-ndjson");
  const input = {
    prompt: body.prompt,
    x,
    y,
    w,
    h,
    aesthetic: body.aesthetic,
    styleHint: body.styleHint,
    authorName: body.authorName ?? body.handle,
    dedication: body.dedication,
    fingerprint: body.fingerprint,
    holdId: body.holdId,
    visitor,
    admin,
  };

  if (!wantsStream) {
    const result = await runPreview(input, () => {});
    const status = result.ok ? 200 : 422;
    const res = NextResponse.json(result, { status });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await runPreview(input, (stage) => send(stage));
        send(result);
      } catch (err) {
        send({ ok: false, error: err instanceof Error ? err.message : "That one did not pass. Try again." });
      } finally {
        controller.close();
      }
    },
  });

  const res = new NextResponse(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
