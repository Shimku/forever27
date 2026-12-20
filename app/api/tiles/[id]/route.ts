import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { bumpViews, getTile } from "@/lib/db/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await ctx.params;
  const tile = await getTile(id, true);
  if (!tile) return NextResponse.json({ error: "Missing" }, { status: 404 });
  if (new URL(req.url).searchParams.get("view") === "1") await bumpViews(id);
  return NextResponse.json({ tile });
}
