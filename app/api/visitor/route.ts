import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { ensureVisitor, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  const body = (await req.json().catch(() => ({}))) as { fingerprint?: string };
  const visitor = await ensureVisitor(body.fingerprint);
  const res = NextResponse.json({ ok: true });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
