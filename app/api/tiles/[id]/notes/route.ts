import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { getTile, insertTileNote } from "@/lib/db/repo";
import { moderateNote, sanitizeText } from "@/lib/moderate";
import { bumpRate, ensureVisitor, visitorCookie } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await ctx.params;
  const tile = await getTile(id, false);
  if (!tile) return NextResponse.json({ error: "Tile not found." }, { status: 404 });

  const body = (await req.json()) as { author?: string; body?: string };
  const visitor = await ensureVisitor();
  const limit = await bumpRate("note:" + visitor.id, 10 * 60 * 1000, 12);
  if (!limit.ok) {
    const res = NextResponse.json({ error: "Take a breath before leaving another note." }, { status: 429 });
    if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
    return res;
  }

  const rawBody = sanitizeText((body.body || "").trim());
  const bad = moderateNote(rawBody);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });

  const author = sanitizeText((body.author || "").trim()).slice(0, 28) || "Visitor";
  const note = await insertTileNote(id, author, rawBody);
  const res = NextResponse.json({ ok: true, note });
  if (visitor.setCookie) res.cookies.set(visitorCookie(visitor.setCookie));
  return res;
}
