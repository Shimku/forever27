import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { upvoteTile } from "@/lib/db/repo";
import { ensureVisitor, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await ctx.params;
  const visitor = await ensureVisitor();
  const result = await upvoteTile(id, visitor.id);
  const res = NextResponse.json({ ok: true, ...result });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
