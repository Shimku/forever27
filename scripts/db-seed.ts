import { getDb } from "../lib/db/client";
import { insertTile, seedCount } from "../lib/db/repo";
import { injectGuard } from "../lib/scan";
import { SEEDS } from "../lib/seeds";

async function main() {
  const db = await getDb();
  for (const seed of SEEDS) {
    const existing = await db.get<{ id: string }>("SELECT id FROM tiles WHERE id = ?", [seed.id]);
    const html = injectGuard(seed.html);
    if (existing) {
      await db.run(
        "UPDATE tiles SET x = ?, y = ?, w = ?, h = ?, prompt = ?, title = ?, aesthetic = ?, html = ?, status = ?, kind = 'seed', author_name = ?, dedication = ? WHERE id = ?",
        [
          seed.x,
          seed.y,
          seed.w,
          seed.h,
          seed.prompt,
          seed.title,
          seed.aesthetic,
          html,
          "unverified_local",
          seed.authorName,
          seed.dedication,
          seed.id,
        ],
      );
      console.log(`updated ${seed.id}`);
      continue;
    }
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
    console.log(`inserted ${seed.id}`);
  }
  console.log(`seed tiles: ${await seedCount()}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
