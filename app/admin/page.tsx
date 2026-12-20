"use client";

import { useEffect, useState } from "react";

export default function AdminPage() {
  const [data, setData] = useState<{ tiles?: { id: string; title: string; status: string; x: number; y: number }[]; ledger?: unknown[] } | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    const key = new URLSearchParams(window.location.search).get("key");
    const res = await fetch(`/api/admin${key ? `?key=${encodeURIComponent(key)}` : ""}`);
    if (!res.ok) {
      setErr("Admin only");
      return;
    }
    setData(await res.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function act(action: string, id: string) {
    await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, id }) });
    load();
  }

  if (err) return <main style={{ padding: 24 }}>{err}</main>;
  if (!data) return <main style={{ padding: 24 }}>Loading</main>;
  return (
    <main style={{ padding: 24 }}>
      <div className="mono">Curator</div>
      <ul>
        {(data.tiles || []).map((t) => (
          <li key={t.id} style={{ margin: "8px 0" }}>
            {t.title} / {t.status}{" "}
            <button onClick={() => act("hide", t.id)}>Hide</button>{" "}
            <button onClick={() => act("restore", t.id)}>Restore</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
