import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { runPlace } from "@/lib/pipeline";
import { bumpRate, ensureVisitor, isAdminRequest, visitorCookie, ipFromHeaders } from "@/lib/visitor";
import { hmac } from "@/lib/secret";
import { quotaState } from "@/lib/visitor";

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
    dedication?: string;
    fingerprint?: string;
    holdId?: string;
  };
  const visitor = await ensureVisitor(body.fingerprint);
  const admin = await isAdminRequest(req);
  const ipKey = "ip:" + hmac(ipFromHeaders(req.headers));
  const ipLimit = await bumpRate(ipKey, 60 * 60 * 1000, 5);
  const globalLimit = await bumpRate("global:hour", 60 * 60 * 1000, 60);
  if ((!ipLimit.ok || !globalLimit.ok) && !admin) {
    const res = NextResponse.json({ ok: false, error: "The studio is resting. Back soon." }, { status: 429 });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const quota = await quotaState(visitor, admin);
  if (!quota.allowed) {
    const res = NextResponse.json(
      { ok: false, error: quota.reason || "You have used all 3 tiles on this wall.", existingTileId: quota.existingTileId },
      { status: 409 },
    );
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await runPlace(
          {
            prompt: body.prompt,
            x: body.x,
            y: body.y,
            w: body.w,
            h: body.h,
            aesthetic: body.aesthetic,
            styleHint: body.styleHint,
            authorName: body.authorName,
            dedication: body.dedication,
            fingerprint: body.fingerprint,
            holdId: body.holdId,
            visitor,
            admin,
          },
          (stage) => send(stage),
        );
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
