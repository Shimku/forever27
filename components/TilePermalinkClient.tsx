"use client";

import { useState } from "react";
import Link from "next/link";
import { aestheticById } from "@/lib/aesthetics";
import { downloadKeepsakePng, formatStampDate } from "@/lib/keepsake";
import MerryShipmasStrip from "@/components/MerryShipmasStrip";
import SandboxReceipt from "@/components/SandboxReceipt";
import { coordLabel, type TileDetail, type TileNote } from "@/lib/types";

export default function TilePermalinkClient({ initialTile }: { initialTile: TileDetail }) {
  const [tile, setTile] = useState<TileDetail>(initialTile);
  const [copied, setCopied] = useState(false);
  const [upvoting, setUpvoting] = useState(false);
  const [noteAuthor, setNoteAuthor] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState("");

  const aesthetic = aestheticById(tile.aesthetic);

  const handleUpvote = async () => {
    if (upvoting) return;
    setUpvoting(true);
    try {
      const r = await fetch(`/api/tiles/${tile.id}/upvote`, { method: "POST" });
      if (r.ok) {
        const d = (await r.json()) as { upvotes: number };
        setTile((p) => ({ ...p, upvotes: d.upvotes }));
      }
    } finally {
      setUpvoting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim() || noteBusy) return;
    setNoteBusy(true);
    setNoteError("");
    try {
      const r = await fetch(`/api/tiles/${tile.id}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ author: noteAuthor.trim(), body: noteBody.trim() }),
      });
      const data = (await r.json()) as { ok?: boolean; note?: TileNote; error?: string };
      if (!r.ok || !data.note) {
        setNoteError(data.error || "Could not save note.");
      } else {
        setTile((prev) => ({ ...prev, notes: [data.note!, ...prev.notes] }));
        setNoteBody("");
      }
    } catch {
      setNoteError("Could not save note.");
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg)", display: "flex", flexDirection: "column" }}>
      <MerryShipmasStrip />
      <main style={{ maxWidth: 920, margin: "0 auto", padding: "28px 20px 64px", position: "relative", zIndex: 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <Link href={`/?tile=${tile.id}`} className="mono" style={{ color: "var(--ink-2)", textDecoration: "none" }}>
          Back to Forever27 Wall
        </Link>
        <span className="mono" style={{ color: "var(--ink-3)" }}>
          {coordLabel(tile.x, tile.y)}  {tile.w}x{tile.h}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))",
          gap: 28,
          alignItems: "start",
        }}
      >
        <div
          style={{
            width: "100%",
            aspectRatio: `${tile.w} / ${tile.h}`,
            borderRadius: 12,
            overflow: "hidden",
            border: "1px solid var(--border)",
            boxShadow: "var(--elev-2)",
            background: "var(--surface)",
          }}
        >
          <iframe
            sandbox="allow-scripts"
            srcDoc={tile.html}
            title={tile.title}
            style={{ width: "100%", height: "100%", border: 0, display: "block" }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: aesthetic.accent }} />
              <span className="mono" style={{ color: "var(--ink-2)" }}>{aesthetic.name}</span>
            </div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em" }}>{tile.title}</h1>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 10,
              background: "var(--surface)",
              border: "1px solid var(--hairline)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div className="mono" style={{ color: "var(--ink-2)" }}>
              {tile.authorName
                ? `Left by ${tile.authorName} on ${formatStampDate(tile.createdAt)}`
                : `Left on ${formatStampDate(tile.createdAt)}`}
            </div>
            {tile.dedication && (
              <div style={{ fontSize: 15, fontStyle: "italic" }}>&ldquo;{tile.dedication}&rdquo;</div>
            )}
            <div style={{ fontSize: 13, color: "var(--ink-2)" }}>{tile.prompt}</div>
          </div>

          <SandboxReceipt tile={tile} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              onClick={handleUpvote}
              disabled={upvoting}
              style={{
                border: "1px solid var(--border)",
                background: "var(--surface)",
                borderRadius: 8,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Upvote ({tile.upvotes})
            </button>
            <button
              type="button"
              onClick={handleCopy}
              style={{
                border: "1px solid var(--border)",
                background: "var(--surface)",
                borderRadius: 8,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {copied ? "Link copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={() => downloadKeepsakePng(tile)}
              style={{
                border: 0,
                background: "var(--ink)",
                color: "var(--bg)",
                borderRadius: 8,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Download keepsake PNG
            </button>
          </div>

          <section style={{ borderTop: "1px solid var(--hairline)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="mono" style={{ color: "var(--ink-2)" }}>
              Guestbook marks ({tile.notes.length})
            </div>
            <form onSubmit={handleAddNote} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="f27-note-form" style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.75fr) minmax(0, 1.6fr) auto", gap: 6 }}>
                <input
                  type="text"
                  value={noteAuthor}
                  onChange={(e) => setNoteAuthor(e.target.value)}
                  placeholder="Name"
                  maxLength={28}
                  style={{ padding: "7px 9px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface)", fontSize: 12 }}
                />
                <input
                  type="text"
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder="Leave a 1-line mark..."
                  maxLength={120}
                  style={{ padding: "7px 9px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface)", fontSize: 12 }}
                />
                <button
                  type="submit"
                  disabled={noteBusy || !noteBody.trim()}
                  style={{ border: 0, borderRadius: 6, padding: "7px 14px", background: "var(--accent)", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                >
                  Sign
                </button>
              </div>
              {noteError && <span style={{ fontSize: 11, color: "var(--bad)" }}>{noteError}</span>}
            </form>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {tile.notes.length > 0 ? (
                tile.notes.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "var(--surface)",
                      border: "1px solid var(--hairline)",
                      fontSize: 13,
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <span><strong>{n.author}:</strong> {n.body}</span>
                    <span className="mono" style={{ color: "var(--ink-4)", flexShrink: 0 }}>{formatStampDate(n.createdAt)}</span>
                  </div>
                ))
              ) : (
                <span style={{ fontSize: 13, color: "var(--ink-3)" }}>No marks yet. Sign this tile for 2027.</span>
              )}
            </div>
          </section>
        </div>
      </div>
      </main>
    </div>
  );
}
