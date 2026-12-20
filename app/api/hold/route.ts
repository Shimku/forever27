import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { createHold } from "@/lib/db/repo";
import { ensureVisitor, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json()) as { x: number; y: number; w: number; h: number; fingerprint?: string };
  const visitor = await ensureVisitor(body.fingerprint);
  const hold = await createHold(visitor.id, body.x, body.y, body.w, body.h);
  const res = hold
    ? NextResponse.json({ ok: true, holdId: hold.id, expiresAt: hold.expiresAt })
    : NextResponse.json({ ok: false, error: "Taken" }, { status: 409 });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
