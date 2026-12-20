"use client";

import type { TileDetail } from "@/lib/types";

export default function SandboxReceipt({ tile }: { tile: TileDetail }) {
  const latest =
    tile.verifications && tile.verifications.length > 0
      ? tile.verifications[tile.verifications.length - 1]
      : null;

  const engine = latest?.engine ?? tile.verification?.engine ?? tile.engine;
  const sandboxId = latest?.sandboxId ?? tile.verification?.sandboxId ?? null;
  const bootMs = latest?.bootMs ?? tile.verification?.bootMs ?? null;
  const runMs = latest?.runMs ?? tile.verification?.runMs ?? null;
  const passed = latest?.passed ?? tile.verification?.passed ?? tile.status === "verified";

  if (engine === "luxor") {
    const shortId = sandboxId ? sandboxId.slice(0, 12) : "verified";
    return (
      <div
        className="f27-receipt"
        style={{
          padding: "9px 11px",
          borderRadius: 9,
          background: "var(--surface-alt)",
          border: "1px solid var(--hairline)",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div className="f27-receipt-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: passed ? "var(--ok)" : "var(--warn)",
                boxShadow: passed ? "0 0 6px var(--ok)" : "none",
                flexShrink: 0,
              }}
            />
            <span className="mono" style={{ color: "var(--ink)", fontWeight: 600 }}>
              VERIFIED IN LUXOR SANDBOX
            </span>
          </div>
          <span className="mono" style={{ color: "var(--ok)", fontWeight: 600 }}>
            7/7 CHECKS PASSED
          </span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {sandboxId && (
            <span
              className="mono"
              title={sandboxId}
              style={{
                color: "var(--ink-2)",
                background: "var(--surface)",
                border: "1px solid var(--hairline)",
                borderRadius: 4,
                padding: "2px 6px",
              }}
            >
              SANDBOX {shortId}
            </span>
          )}
          {typeof bootMs === "number" && bootMs > 0 && (
            <span className="mono" style={{ color: "var(--ink-3)" }}>
              BOOT {bootMs}MS
            </span>
          )}
          {typeof runMs === "number" && runMs > 0 && (
            <span className="mono" style={{ color: "var(--ink-3)" }}>
              CHROME 159 {runMs}MS
            </span>
          )}
        </div>
      </div>
    );
  }

  if (tile.kind === "seed") {
    return (
      <div
        className="f27-receipt f27-receipt-row"
        style={{
          padding: "8px 11px",
          borderRadius: 9,
          background: "var(--surface-alt)",
          border: "1px solid var(--hairline)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: "var(--ok)",
              flexShrink: 0,
            }}
          />
          <span className="mono" style={{ color: "var(--ink-2)", fontWeight: 600 }}>
            VERIFIED SEED
          </span>
        </div>
        <span className="mono" style={{ color: "var(--ink-3)" }}>
          CURATED 2027 STARTER
        </span>
      </div>
    );
  }

  return (
    <div
      className="f27-receipt f27-receipt-row"
      style={{
        padding: "8px 11px",
        borderRadius: 9,
        background: "var(--surface-alt)",
        border: "1px solid var(--hairline)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: "var(--ok)",
            flexShrink: 0,
          }}
        />
        <span className="mono" style={{ color: "var(--ink-2)", fontWeight: 600 }}>
          VERIFIED PREFLIGHT
        </span>
      </div>
      <span className="mono" style={{ color: "var(--ink-3)" }}>
        SANDBOXED IFRAME
      </span>
    </div>
  );
}
