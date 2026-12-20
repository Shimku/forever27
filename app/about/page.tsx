import { ensureReady } from "@/lib/boot";
import { recentLuxor } from "@/lib/db/repo";
import { luxorConfigured } from "@/lib/verify";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  await ensureReady();
  const luxor = await recentLuxor(8);
  const on = luxorConfigured();
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px 64px" }}>
      <a href="/" className="mono" style={{ color: "var(--ink-3)", textDecoration: "none" }}>
        Forever27
      </a>
      <h1 className="doto" style={{ fontSize: 48, margin: "12px 0 24px" }}>
        2027
      </h1>
      <section style={{ display: "grid", gap: 28 }}>
        <div>
          <div className="mono" style={{ color: "var(--accent)" }}>
            How a tile is made
          </div>
          <p style={{ color: "var(--ink-2)", lineHeight: 1.5 }}>Prompt, generate, Luxor Sandbox, grid.</p>
        </div>
        <div>
          <div className="mono" style={{ color: "var(--accent)" }}>
            Proof
          </div>
          {on ? (
            luxor.length ? (
              <ul style={{ paddingLeft: 18, color: "var(--ink-2)" }}>
                {luxor.map((row) => (
                  <li key={row.sandbox_id + row.created_at}>
                    {row.sandbox_id} / {row.total_ms} ms
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ color: "var(--ink-2)" }}>No Luxor runs yet.</p>
            )
          ) : (
            <p style={{ color: "var(--ink-2)" }}>Luxor verification turns on when LUXOR_API_KEY is configured.</p>
          )}
        </div>
        <div>
          <div className="mono" style={{ color: "var(--accent)" }}>
            Privacy
          </div>
          <p style={{ color: "var(--ink-2)", lineHeight: 1.5 }}>One forever tile each, with 3 free preview tries before you lock it in. We store hashes, never raw fingerprints or IPs.</p>
        </div>
      </section>
    </main>
  );
}
