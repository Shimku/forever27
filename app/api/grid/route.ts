import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { counts, listViewerDrafts, listVisibleTiles } from "@/lib/db/repo";
import { luxorConfigured } from "@/lib/verify";
import { claimsForViewer, currentViewerContext } from "@/lib/visitor";
import { llmConfigured } from "@/lib/generate/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const since = Number(url.searchParams.get("since") || 0);
  const tiles = await listVisibleTiles(since);
  const c = await counts();
  const { ipHash, visitorId } = await currentViewerContext();
  const [viewer, drafts] = await Promise.all([
    claimsForViewer(ipHash, visitorId),
    listViewerDrafts(ipHash, visitorId),
  ]);
  return NextResponse.json({
    tiles,
    counts: c,
    viewer,
    drafts,
    engine: luxorConfigured() ? "luxor" : "local_preflight",
    llm: llmConfigured(),
    now: Date.now(),
  });
}
