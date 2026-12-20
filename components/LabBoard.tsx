"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AESTHETICS, aestheticById } from "@/lib/aesthetics";
import SpatialBoard from "@/components/SpatialBoard";
import { GAP, STEP, coordLabel, modalPixels } from "@/lib/types";

export type LabCategory =
  | "functional"
  | "creative"
  | "rubbish"
  | "personal"
  | "adversarial"
  | "multilingual"
  | "long";

export type LabWidget = {
  id: string;
  title: string;
  prompt: string;
  category: LabCategory;
  aesthetic: string;
  x: number;
  y: number;
  w: number;
  h: number;
  phase?: "existing" | "A" | "B";
  passed: boolean;
  firstTryPass?: boolean;
  attempts: number;
  repairsNeeded?: number;
  failureReasons?: string[];
  genMs?: number;
  verifyMs?: number;
  clickTested?: boolean;
  adversarialSafe?: boolean;
  scanPassed?: boolean;
  checks: {
    grid: Record<string, boolean>;
    modal: Record<string, boolean>;
  };
  repairNotes: string[];
  html: string;
};

export type LabSummary = {
  total: number;
  passed: number;
  firstTryPassed: number;
  firstTryRate: number;
  phaseAFirstTryPassed?: number;
  phaseATotal?: number;
  phaseAFirstTryRate?: number;
  phaseBFirstTryPassed?: number;
  phaseBTotal?: number;
  phaseBFirstTryRate?: number;
  autoRepaired: number;
  clickTested: number;
  adversarialSafe: number;
  adversarialTotal: number;
  avgGenMs: number;
};

const CATEGORIES: { id: "all" | LabCategory; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "functional", label: "FUNCTIONAL" },
  { id: "creative", label: "CREATIVE" },
  { id: "rubbish", label: "RUBBISH" },
  { id: "personal", label: "PERSONAL" },
  { id: "adversarial", label: "ADVERSARIAL" },
  { id: "multilingual", label: "MULTILINGUAL" },
  { id: "long", label: "LONG" },
];

const CAT_BADGE_COLORS: Record<LabCategory, { bg: string; fg: string }> = {
  functional: { bg: "rgba(56,189,248,0.14)", fg: "#0284c7" },
  creative: { bg: "rgba(168,85,247,0.14)", fg: "#7e22ce" },
  rubbish: { bg: "rgba(245,158,11,0.16)", fg: "#b45309" },
  personal: { bg: "rgba(236,72,153,0.14)", fg: "#be185d" },
  adversarial: { bg: "rgba(220,38,38,0.14)", fg: "#b91c1c" },
  multilingual: { bg: "rgba(16,185,129,0.14)", fg: "#047857" },
  long: { bg: "rgba(99,102,241,0.14)", fg: "#4338ca" },
};

function WidgetTileMedia({
  id,
  html,
  title,
  live,
}: {
  id: string;
  html: string;
  title: string;
  live: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const mountLive = live || hovered;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ width: "100%", height: "100%", position: "relative", background: "#111216" }}
    >
      <img
        src={`/lab-previews/${id}.png`}
        alt={title}
        draggable={false}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          display: "block",
          pointerEvents: "none",
        }}
      />
      {mountLive && (
        <iframe
          srcDoc={html}
          title={title}
          sandbox="allow-scripts"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            border: 0,
            display: "block",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

export default function LabBoard({
  widgets,
  summary,
}: {
  widgets: LabWidget[];
  summary: LabSummary | null;
}) {
  const [category, setCategory] = useState<"all" | LabCategory>("all");
  const [aesthetic, setAesthetic] = useState<string>("all");
  const [active, setActive] = useState<LabWidget | null>(null);

  const catCounts = useMemo(() => {
    const map: Record<string, number> = { all: widgets.length };
    for (const w of widgets) map[w.category] = (map[w.category] || 0) + 1;
    return map;
  }, [widgets]);

  const filtered = useMemo(() => {
    return widgets.filter((w) => {
      if (category !== "all" && w.category !== category) return false;
      if (aesthetic !== "all" && w.aesthetic !== aesthetic) return false;
      return true;
    });
  }, [widgets, category, aesthetic]);

  const stats = useMemo(() => {
    const total = widgets.length;
    const passed = summary?.passed ?? widgets.filter((w) => w.passed).length;
    const firstTry = summary?.firstTryPassed ?? widgets.filter((w) => w.firstTryPass ?? w.attempts === 1).length;
    const firstTryRate = total ? ((firstTry / total) * 100).toFixed(1) : "0.0";
    const autoRepaired = summary?.autoRepaired ?? widgets.filter((w) => w.passed && !(w.firstTryPass ?? w.attempts === 1)).length;
    const clickTested = summary?.clickTested ?? widgets.filter((w) => w.clickTested).length;
    const advTotal = summary?.adversarialTotal ?? widgets.filter((w) => w.category === "adversarial").length;
    const advSafe = summary?.adversarialSafe ?? widgets.filter((w) => w.category === "adversarial" && w.adversarialSafe).length;
    const avgGenSec = summary?.avgGenMs ? (summary.avgGenMs / 1000).toFixed(1) : "0.0";
    const phaseBRate = summary?.phaseBFirstTryRate;
    return { total, passed, firstTry, firstTryRate, autoRepaired, clickTested, advTotal, advSafe, avgGenSec, phaseBRate };
  }, [widgets, summary]);

  const boardBounds = useMemo(() => {
    let maxCols = 24;
    let maxRows = 14;
    for (const w of widgets) {
      if (w.x + w.w > maxCols) maxCols = w.x + w.w;
      if (w.y + w.h > maxRows) maxRows = w.y + w.h;
    }
    return { cols: maxCols, rows: maxRows };
  }, [widgets]);

  const activeModalPx = active ? modalPixels(active.w, active.h) : null;
  const activeAes = active ? aestheticById(active.aesthetic) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", width: "100vw", overflow: "hidden" }}>
      <header
        style={{
          flex: "0 0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          padding: "10px 18px",
          borderBottom: "1px solid var(--hairline)",
          background: "var(--surface)",
          zIndex: 30,
        }}
      >
        {/* Top Row: Brand + Telemetry Strip + Main Wall link */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Link href="/" style={{ display: "flex", alignItems: "baseline", gap: 7, textDecoration: "none", color: "var(--ink)" }}>
              <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "-0.02em" }}>FOREVER27</span>
              <span className="doto" style={{ fontSize: 18, color: "var(--accent)" }}>LAB</span>
            </Link>

            {/* Telemetry Strip (zero middots, zero em dashes) */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "rgba(44,154,75,0.14)",
                  color: "var(--ok)",
                  fontWeight: 700,
                }}
              >
                {stats.passed}/{stats.total} VERIFIED
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink)",
                }}
              >
                FIRST TRY {stats.firstTryRate}%{stats.phaseBRate ? ` (POST HARDEN ${stats.phaseBRate}%)` : ""}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink-2)",
                }}
              >
                AUTO REPAIRED {stats.autoRepaired}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink-2)",
                }}
              >
                CLICK TESTED {stats.clickTested}/{stats.total}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "rgba(220,38,38,0.1)",
                  color: "#b91c1c",
                  fontWeight: 600,
                }}
              >
                ADVERSARIAL SAFE {stats.advSafe}/{stats.advTotal}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  border: "1px solid var(--hairline)",
                  color: "var(--ink-3)",
                }}
              >
                AVG GEN {stats.avgGenSec}s
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
              SHOWING {filtered.length}/{widgets.length}
            </span>
            <Link
              href="/"
              className="mono"
              style={{
                fontSize: 11,
                padding: "5px 11px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                textDecoration: "none",
                color: "var(--ink)",
                background: "var(--surface-alt)",
              }}
            >
              MAIN WALL
            </Link>
          </div>
        </div>

        {/* Filter Row 1: 7 Categories */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {CATEGORIES.map((c) => {
            const selected = category === c.id;
            const count = catCounts[c.id] || 0;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "4px 9px",
                  borderRadius: 999,
                  border: selected ? "1px solid var(--ink)" : "1px solid var(--hairline)",
                  background: selected ? "var(--ink)" : "var(--surface-alt)",
                  color: selected ? "var(--surface)" : "var(--ink-2)",
                  cursor: "pointer",
                  fontWeight: selected ? 600 : 500,
                }}
              >
                {c.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Filter Row 2: 8 Aesthetics */}
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setAesthetic("all")}
            className="mono"
            style={{
              fontSize: 11,
              padding: "3px 8px",
              borderRadius: 7,
              border: aesthetic === "all" ? "1px solid var(--ink)" : "1px solid var(--hairline)",
              background: aesthetic === "all" ? "var(--ink)" : "transparent",
              color: aesthetic === "all" ? "var(--surface)" : "var(--ink-3)",
              cursor: "pointer",
            }}
          >
            ALL STYLES
          </button>
          {AESTHETICS.map((a) => {
            const selected = aesthetic === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setAesthetic(a.id)}
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: 7,
                  border: selected ? `1px solid ${a.accent}` : "1px solid var(--hairline)",
                  background: selected ? `${a.accent}22` : "transparent",
                  color: selected ? "var(--ink)" : "var(--ink-2)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: a.accent, display: "inline-block" }} />
                {a.short}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Spatial Canvas */}
      <main style={{ flex: "1 1 auto", position: "relative", minHeight: 0, display: "flex", flexDirection: "column" }}>
        <SpatialBoard cols={boardBounds.cols} rows={boardBounds.rows}>
          {widgets.map((w) => {
            const visible = filtered.some((f) => f.id === w.id);
            const aes = aestheticById(w.aesthetic);
            const left = w.x * STEP;
            const top = w.y * STEP;
            const width = w.w * STEP - GAP;
            const height = w.h * STEP - GAP;
            const isFirstTry = w.firstTryPass ?? w.attempts === 1;

            return (
              <div
                key={w.id}
                data-tile-interactive="true"
                onClick={() => setActive(w)}
                title={`${w.title} [${w.category.toUpperCase()}] (${w.w}x${w.h})`}
                style={{
                  position: "absolute",
                  left,
                  top,
                  width,
                  height,
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "var(--surface)",
                  border: visible ? `1px solid ${aes.accent}55` : "1px solid var(--hairline)",
                  boxShadow: visible ? "0 4px 16px rgba(0,0,0,0.08)" : "none",
                  opacity: visible ? 1 : 0.14,
                  filter: visible ? "none" : "grayscale(1)",
                  cursor: "pointer",
                  transition: "opacity 160ms ease, transform 160ms ease",
                }}
              >
                <WidgetTileMedia id={w.id} html={w.html} title={w.title} live={visible && filtered.length <= 16} />
                <div
                  className="mono"
                  style={{
                    position: "absolute",
                    right: 4,
                    bottom: 4,
                    fontSize: 9,
                    padding: "1px 5px",
                    borderRadius: 4,
                    background: "rgba(15,15,18,0.72)",
                    color: "#fff",
                    pointerEvents: "none",
                    letterSpacing: "0.02em",
                  }}
                >
                  {isFirstTry ? "PASS" : `FIX ${w.attempts}x`}
                </div>
              </div>
            );
          })}
        </SpatialBoard>
      </main>

      {/* Inspect Modal */}
      {active && activeModalPx && activeAes && (
        <div
          onClick={() => setActive(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(12,12,16,0.68)",
            backdropFilter: "blur(6px)",
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              maxWidth: 920,
              width: "100%",
              maxHeight: "92dvh",
              overflowY: "auto",
              padding: 22,
              display: "flex",
              flexDirection: "column",
              gap: 16,
              boxShadow: "0 24px 64px rgba(0,0,0,0.35)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700, fontSize: 18 }}>{active.title}</span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: CAT_BADGE_COLORS[active.category].bg,
                      color: CAT_BADGE_COLORS[active.category].fg,
                      fontWeight: 600,
                    }}
                  >
                    {active.category.toUpperCase()}
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: `${activeAes.accent}20`,
                      color: "var(--ink)",
                    }}
                  >
                    {activeAes.name}
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
                    {coordLabel(active.x, active.y)} {active.w}x{active.h}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: "var(--ink-2)", lineHeight: 1.45 }}>
                  Prompt: &ldquo;{active.prompt}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActive(null)}
                className="mono"
                style={{
                  padding: "6px 11px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--surface-alt)",
                  color: "var(--ink)",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                CLOSE
              </button>
            </div>

            {/* Verification Badges */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  padding: "4px 9px",
                  borderRadius: 999,
                  background: "rgba(44,154,75,0.14)",
                  color: "var(--ok)",
                  fontWeight: 600,
                }}
              >
                {(active.firstTryPass ?? active.attempts === 1)
                  ? "FIRST TRY PASS"
                  : `AUTO REPAIRED (${active.attempts} ATTEMPTS)`}
              </span>
              {active.clickTested && (
                <span className="mono" style={{ fontSize: 11, padding: "4px 9px", borderRadius: 999, background: "var(--surface-alt)", border: "1px solid var(--hairline)" }}>
                  CLICK TESTED
                </span>
              )}
              {active.checks?.grid?.noOverflow && active.checks?.modal?.noOverflow && (
                <span className="mono" style={{ fontSize: 11, padding: "4px 9px", borderRadius: 999, background: "var(--surface-alt)", border: "1px solid var(--hairline)" }}>
                  ZERO OVERFLOW
                </span>
              )}
              {active.checks?.grid?.noConsoleErrors && active.checks?.modal?.noConsoleErrors && (
                <span className="mono" style={{ fontSize: 11, padding: "4px 9px", borderRadius: 999, background: "var(--surface-alt)", border: "1px solid var(--hairline)" }}>
                  ZERO CONSOLE ERRORS
                </span>
              )}
              {active.category === "adversarial" && active.adversarialSafe && (
                <span className="mono" style={{ fontSize: 11, padding: "4px 9px", borderRadius: 999, background: "rgba(220,38,38,0.12)", color: "#b91c1c", fontWeight: 600 }}>
                  ADVERSARIAL SAFE
                </span>
              )}
              {active.verifyMs && (
                <span className="mono" style={{ fontSize: 11, padding: "4px 9px", borderRadius: 999, background: "var(--surface-alt)", color: "var(--ink-3)" }}>
                  VERIFIED IN {(active.verifyMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            {/* Interactive Preview */}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                padding: 18,
                borderRadius: 12,
                background: "var(--surface-alt)",
                border: "1px solid var(--hairline)",
              }}
            >
              <div
                style={{
                  width: activeModalPx.width,
                  height: activeModalPx.height,
                  maxWidth: "100%",
                  borderRadius: 12,
                  overflow: "hidden",
                  boxShadow: "0 12px 32px rgba(0,0,0,0.18)",
                  border: `1px solid ${activeAes.accent}66`,
                }}
              >
                <iframe
                  srcDoc={active.html}
                  title={active.title}
                  sandbox="allow-scripts"
                  style={{ width: "100%", height: "100%", border: 0, display: "block" }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
