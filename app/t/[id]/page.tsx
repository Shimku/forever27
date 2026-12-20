import { notFound } from "next/navigation";
import { ensureReady } from "@/lib/boot";
import { getTile } from "@/lib/db/repo";
import TilePermalinkClient from "@/components/TilePermalinkClient";

export const dynamic = "force-dynamic";

export default async function TilePage({ params }: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await params;
  const tile = await getTile(id, true);
  if (!tile) notFound();
  return <TilePermalinkClient initialTile={tile} />;
}
