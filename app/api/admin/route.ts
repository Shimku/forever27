import { NextResponse } from "next/server";
import { ensureReady } from "@/lib/boot";
import { ledgerRows, listAllTiles, updateTileStatus } from "@/lib/db/repo";
import { adminCookie, isAdminRequest } from "@/lib/visitor";
import { safeEqual } from "@/lib/secret";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  const secret = process.env.ADMIN_SECRET;
  if (secret && key && safeEqual(key, secret)) {
    const res = NextResponse.json({ ok: true, tiles: await listAllTiles(), ledger: await ledgerRows() });
    res.cookies.set(adminCookie());
    return res;
  }
  if (!(await isAdminRequest(req))) return NextResponse.json({ error: "No" }, { status: 401 });
  return NextResponse.json({ ok: true, tiles: await listAllTiles(), ledger: await ledgerRows() });
}

export async function POST(req: Request) {
  await ensureReady();
  if (!(await isAdminRequest(req))) return NextResponse.json({ error: "No" }, { status: 401 });
  const body = (await req.json()) as { action: string; id: string };
  if (body.action === "hide") await updateTileStatus(body.id, "hidden");
  if (body.action === "restore") await updateTileStatus(body.id, "unverified_local");
  return NextResponse.json({ ok: true, tiles: await listAllTiles() });
}
