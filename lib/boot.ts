import { injectGuard } from "./scan";
import { insertTile, seedCount } from "./db/repo";
import { SEEDS } from "./seeds";

let booting: Promise<void> | null = null;

export function ensureReady() {
  if (!booting) booting = boot();
  return booting;
}

async function boot() {
  const { getDb } = await import("./db/client");
  await getDb();
  if ((await seedCount()) >= SEEDS.length) {
    await refreshSeedHtml();
    return;
  }
  for (const seed of SEEDS) {
    const html = injectGuard(seed.html);
    await insertTile({
      id: seed.id,
      x: seed.x,
      y: seed.y,
      w: seed.w,
      h: seed.h,
      prompt: seed.prompt,
      title: seed.title,
      aesthetic: seed.aesthetic,
      html,
      status: "unverified_local",
      kind: "seed",
      authorHash: null,
      authorName: seed.authorName,
      dedication: seed.dedication,
      demo: false,
    });
  }
}

async function refreshSeedHtml() {
  const { getDb } = await import("./db/client");
  const db = await getDb();
  for (const seed of SEEDS) {
    await db.run(
      "UPDATE tiles SET x = ?, y = ?, w = ?, h = ?, html = ?, title = ?, prompt = ?, aesthetic = ?, author_name = ?, dedication = ? WHERE id = ? AND kind = 'seed'",
      [
        seed.x,
        seed.y,
        seed.w,
        seed.h,
        injectGuard(seed.html),
        seed.title,
        seed.prompt,
        seed.aesthetic,
        seed.authorName,
        seed.dedication,
        seed.id,
      ],
    );
  }
}
