import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { counts, recentLuxor, spendSince, tilesSince } from "@/lib/db/repo";
import { llmConfigured } from "@/lib/generate/llm";
import { luxorConfigured } from "@/lib/verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await ensureReady();
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  const hour = new Date();
  hour.setMinutes(0, 0, 0);
  return NextResponse.json({
    counts: await counts(),
    engine: luxorConfigured() ? "luxor" : "local_preflight",
    llm: llmConfigured(),
    tilesToday: await tilesSince(day.getTime()),
    tilesHour: await tilesSince(hour.getTime()),
    spendToday: await spendSince(day.getTime()),
    luxor: await recentLuxor(8),
    caps: {
      daily: Number(process.env.DAILY_TILE_CAP || 300),
      hourly: Number(process.env.HOURLY_TILE_CAP || 40),
      usd: Number(process.env.DAILY_USD_CAP || 8),
    },
  });
}
