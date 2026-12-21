"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MerryShipmasStrip from "@/components/MerryShipmasStrip";
import SandboxReceipt from "@/components/SandboxReceipt";
import { downloadKeepsakePng, formatStampDate } from "@/lib/keepsake";
import SpatialBoard, { type Plot } from "@/components/SpatialBoard";
import { withTouchBridge } from "@/lib/touch-bridge";
import { WINTER_EVENT } from "@/components/FestiveLayer";
import {
  GAP,
  GRID_COLS,
  GRID_ROWS,
  STEP,
  TOTAL_PLAYABLE_CELLS,
  coordLabel,
  modalPixels,
  plotLabel,
  type GridTile,
  type PreviewDraft,
  type TileDetail,
  type TileNote,
  type ViewerState,
} from "@/lib/types";

type Theme = "system" | "light" | "dark";

// The 6 starter tiles span cells x=20..32, y=17..22. Framed on first load.
const STARTER_CLUSTER: Plot = { x: 20, y: 17, w: 13, h: 6 };

// Generation progress: timed estimate across the 4 pipeline stages, snapped to 100% when the preview lands.
const GEN_STAGES: { until: number; from: number; to: number; label: string }[] = [
  { until: 6, from: 12, to: 46, label: "Writing widget" },
  { until: 10, from: 46, to: 62, label: "Static security scan" },
  { until: 14, from: 62, to: 78, label: "Booting Luxor sandbox" },
];

function generationProgress(elapsedMs: number): { pct: number; label: string } {
  const t = Math.max(0, elapsedMs / 1000);
  let start = 0;
  for (const s of GEN_STAGES) {
    if (t < s.until) {
      const k = (t - start) / (s.until - start);
      return { pct: s.from + (s.to - s.from) * k, label: s.label };
    }
    start = s.until;
  }
  const pct = 78 + 16 * (1 - Math.exp(-(t - 14) / 9));
  return { pct, label: "Running 7 browser checks" };
}

function useGenerationClock(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const started = performance.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed(performance.now() - started), 120);
    return () => window.clearInterval(id);
  }, [active]);
  return elapsed;
}

function GenerationProgress({ elapsedMs, done }: { elapsedMs: number; done: boolean }) {
  const est = generationProgress(elapsedMs);
  const pct = done ? 100 : Math.min(94, est.pct);
  const label = done ? "Preview ready" : est.label;
  const secs = Math.floor(elapsedMs / 1000);
  return (
    <div
      data-generation-progress="true"
      role="progressbar"
      aria-label="Generating widget"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      style={{ display: "flex", flexDirection: "column", gap: 7, paddingTop: 2 }}
    >
      <div
        className="mono"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 12,
          color: "var(--ink-2)",
        }}
      >
        <span aria-live="polite" style={{ color: done ? "var(--accent)" : "var(--ink-2)" }}>
          {label}
        </span>
        <span style={{ color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>{secs}s</span>
      </div>
      <div
        style={{
          height: 4,
          borderRadius: 999,
          background: "rgba(127,127,127,0.18)",
          overflow: "hidden",
        }}
      >
        <div
          data-generation-fill="true"
          style={{
            height: "100%",
            width: `${pct.toFixed(2)}%`,
            borderRadius: 999,
            background: "var(--accent)",
            transition: done ? "width 220ms ease-out" : "width 400ms ease-out",
          }}
        />
      </div>
    </div>
  );
}

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "1x1", w: 1, h: 1 },
  { label: "2x1", w: 2, h: 1 },
  { label: "2x2", w: 2, h: 2 },
  { label: "3x2", w: 3, h: 2 },
  { label: "3x3", w: 3, h: 3 },
  { label: "4x2", w: 4, h: 2 },
];

async function fingerprint() {
  const canvas = document.createElement("canvas");
  canvas.width = 120;
  canvas.height = 24;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.textBaseline = "top";
    ctx.font = "14px sans-serif";
    ctx.fillStyle = "#ec5e26";
    ctx.fillText("forever-grid-2027", 2, 2);
  }
  const raw = [
    canvas.toDataURL(),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.languages.join(","),
    `${screen.width}x${screen.height}`,
    String(navigator.hardwareConcurrency || 0),
  ].join("|");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function applyTheme(theme: Theme) {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

function occupied(tiles: GridTile[], x: number, y: number, w: number, h: number) {
  return tiles.some((t) => x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y);
}

function clampPlot(x: number, y: number, w: number, h: number): Plot {
  const ww = Math.max(1, Math.min(5, w));
  const hh = Math.max(1, Math.min(5, h));
  return {
    x: Math.max(0, Math.min(GRID_COLS - ww, x)),
    y: Math.max(0, Math.min(GRID_ROWS - hh, y)),
    w: ww,
    h: hh,
  };
}

function triesLabel(n: number) {
  return n === 1 ? "1 try left" : `${n} tries left`;
}

export default function GridApp() {
  const [tiles, setTiles] = useState<GridTile[]>([]);
  const [htmlMap, setHtmlMap] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState({ tiles: 0, cellsLeft: TOTAL_PLAYABLE_CELLS });
  const [viewer, setViewer] = useState<ViewerState>({
    claimsUsed: 0,
    claimsMax: 1,
    claimsLeft: 1,
    triesUsed: 0,
    triesMax: 3,
    triesLeft: 3,
    freeMaxCells: 4,
    stripeEnabled: false,
  });
  const [theme, setTheme] = useState<Theme>("light");

  // Placement & composer state
  const [placing, setPlacing] = useState(false);
  const [dragOrigin, setDragOrigin] = useState<{ cx: number; cy: number } | null>(null);
  const [hoverPlot, setHoverPlot] = useState<Plot | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<Plot | null>(null);
  const [holdId, setHoldId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [styleHint, setStyleHint] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [dedication, setDedication] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [genDone, setGenDone] = useState(false);
  const [error, setError] = useState("");

  // Live 3-try Preview & Reposition state
  const [drafts, setDrafts] = useState<PreviewDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [previewPos, setPreviewPos] = useState<{ x: number; y: number } | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [commitBusy, setCommitBusy] = useState(false);
  const [commitError, setCommitError] = useState("");
  const [justLockedId, setJustLockedId] = useState<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState("");
  const checkoutHandledRef = useRef(false);
  const previewDragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const initializedDraftsRef = useRef(false);

  // Inspect plaque modal state
  const [activeTile, setActiveTile] = useState<TileDetail | null>(null);
  const [copied, setCopied] = useState(false);
  const [upvotedIds, setUpvotedIds] = useState<Set<string>>(() => new Set());
  const [focusTarget, setFocusTarget] = useState<(Plot & { nonce: number }) | null>(null);
  const [noteAuthor, setNoteAuthor] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState("");

  const fpRef = useRef<string | null>(null);
  const genElapsed = useGenerationClock(busy);

  const activeDraft = useMemo(
    () => (activeDraftId ? drafts.find((d) => d.id === activeDraftId) ?? null : null),
    [activeDraftId, drafts],
  );

  const currentPreviewPlot = useMemo<Plot | null>(() => {
    if (!activeDraft) return null;
    const x = previewPos ? previewPos.x : activeDraft.x;
    const y = previewPos ? previewPos.y : activeDraft.y;
    return clampPlot(x, y, activeDraft.w, activeDraft.h);
  }, [activeDraft, previewPos]);

  const previewBlocked = useMemo(() => {
    if (!currentPreviewPlot) return false;
    return occupied(tiles, currentPreviewPlot.x, currentPreviewPlot.y, currentPreviewPlot.w, currentPreviewPlot.h);
  }, [currentPreviewPlot, tiles]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("f27_upvoted_ids");
      if (raw) {
        const arr = JSON.parse(raw) as unknown;
        if (Array.isArray(arr)) {
          setUpvotedIds(new Set(arr.filter((v): v is string => typeof v === "string")));
        }
      }
    } catch {}
    const saved = (localStorage.getItem("f27-theme") as Theme | null) || "light";
    setTheme(saved);
    applyTheme(saved);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const cur = (localStorage.getItem("f27-theme") as Theme | null) || "light";
      if (cur === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const changeTheme = (next: Theme) => {
    setTheme(next);
    localStorage.setItem("f27-theme", next);
    applyTheme(next);
  };

  // Leaving pick mode (Cancel button or Escape) must drop the hover outline and any half-finished drag.
  useEffect(() => {
    if (!placing) {
      setHoverPlot(null);
      setDragOrigin(null);
    }
  }, [placing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (placing) {
        setPlacing(false);
        setSelectedPlot(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [placing]);

  const fetchedHtmlIdsRef = useRef<Set<string>>(new Set());
  const syncPausedRef = useRef(false);
  syncPausedRef.current = placing || Boolean(dragOrigin) || busy || commitBusy;

  const fetchTileHtml = useCallback(async (id: string, force = false) => {
    if (!force && fetchedHtmlIdsRef.current.has(id)) return;
    fetchedHtmlIdsRef.current.add(id);
    try {
      const r = await fetch(`/api/tiles/${id}`, { cache: "no-store" });
      if (!r.ok) {
        fetchedHtmlIdsRef.current.delete(id);
        return;
      }
      const data = (await r.json()) as { tile?: TileDetail };
      if (data.tile?.html) {
        setHtmlMap((prev) => (prev[id] === data.tile!.html ? prev : { ...prev, [id]: data.tile!.html }));
      } else {
        fetchedHtmlIdsRef.current.delete(id);
      }
    } catch {
      fetchedHtmlIdsRef.current.delete(id);
    }
  }, []);

  const loadGrid = useCallback(async () => {
    try {
      const res = await fetch("/api/grid", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        tiles: GridTile[];
        counts: { tiles: number; cellsLeft: number };
        viewer?: ViewerState;
        drafts?: PreviewDraft[];
      };
      setTiles(data.tiles);
      setCounts(data.counts);
      if (data.viewer && typeof data.viewer.claimsLeft === "number") {
        setViewer(data.viewer);
      }
      if (Array.isArray(data.drafts)) {
        setDrafts(data.drafts);
        if (!initializedDraftsRef.current) {
          initializedDraftsRef.current = true;
          if (
            data.drafts.length > 0 &&
            (!data.viewer || data.viewer.claimsLeft > 0 || data.viewer.stripeEnabled) &&
            !new URL(window.location.href).searchParams.has("checkout")
          ) {
            const latest = data.drafts[data.drafts.length - 1];
            setActiveDraftId(latest.id);
            setPreviewPos({ x: latest.x, y: latest.y });
          }
        }
      }
      for (const t of data.tiles) {
        if (!fetchedHtmlIdsRef.current.has(t.id)) {
          fetchTileHtml(t.id);
        }
      }
    } catch {}
  }, [fetchTileHtml]);

  useEffect(() => {
    loadGrid();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (syncPausedRef.current) return;
      loadGrid();
    }, 15000);
    return () => clearInterval(timer);
  }, [loadGrid]);

  const openInspect = useCallback(async (id: string, focusOnBoard = false) => {
    setCopied(false);
    setNoteError("");
    try {
      const r = await fetch(`/api/tiles/${id}?view=1`, { cache: "no-store" });
      if (!r.ok) return;
      const data = (await r.json()) as { tile: TileDetail };
      setActiveTile(data.tile);
      if (focusOnBoard) {
        setFocusTarget({
          x: data.tile.x,
          y: data.tile.y,
          w: data.tile.w,
          h: data.tile.h,
          nonce: Date.now(),
        });
      }
      if (data.tile.html) {
        setHtmlMap((prev) => ({ ...prev, [id]: data.tile.html }));
      }
    } catch {}
  }, []);

  const closeInspect = useCallback(() => {
    setActiveTile(null);
    setJustLockedId(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("tile")) {
      url.searchParams.delete("tile");
      const nextSearch = url.searchParams.toString();
      const nextUrl = url.pathname + (nextSearch ? `?${nextSearch}` : "") + url.hash;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const tid = url.searchParams.get("tile");
    if (tid) openInspect(tid, true);
  }, [openInspect]);

  const holdPlot = useCallback(async (p: Plot) => {
    setError("");
    setSelectedPlot(p);
    try {
      if (!fpRef.current) fpRef.current = await fingerprint();
      const r = await fetch("/api/hold", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...p, fingerprint: fpRef.current }),
      });
      const data = (await r.json()) as { ok?: boolean; holdId?: string; error?: string };
      if (data.ok && data.holdId) {
        setHoldId(data.holdId);
      } else {
        setHoldId(null);
        setError(data.error || "Plot is taken.");
      }
    } catch {
      setHoldId(null);
    }
  }, []);

  const onCellPointerDown = (cx: number, cy: number) => {
    setDragOrigin({ cx, cy });
    setHoverPlot({ x: cx, y: cy, w: 2, h: 2 });
  };

  const onCellPointerMove = (cx: number, cy: number) => {
    if (!dragOrigin) {
      setHoverPlot(clampPlot(cx, cy, 2, 2));
      return;
    }
    const minX = Math.min(dragOrigin.cx, cx);
    const minY = Math.min(dragOrigin.cy, cy);
    const w = Math.min(5, Math.abs(cx - dragOrigin.cx) + 1);
    const h = Math.min(5, Math.abs(cy - dragOrigin.cy) + 1);
    setHoverPlot(clampPlot(minX, minY, w, h));
  };

  const onCellPointerUp = () => {
    if (!dragOrigin || !hoverPlot) return;
    const picked = hoverPlot;
    setDragOrigin(null);
    setHoverPlot(null);
    if (!occupied(tiles, picked.x, picked.y, picked.w, picked.h)) {
      setPlacing(false);
      holdPlot(picked);
    }
  };

  const onPreviewDragStart = useCallback(
    (cx: number, cy: number) => {
      if (!currentPreviewPlot) return;
      const dx = Math.max(0, Math.min(currentPreviewPlot.w - 1, cx - currentPreviewPlot.x));
      const dy = Math.max(0, Math.min(currentPreviewPlot.h - 1, cy - currentPreviewPlot.y));
      previewDragOffsetRef.current = { dx, dy };
      setCommitError("");
    },
    [currentPreviewPlot],
  );

  const onPreviewDragMove = useCallback(
    (cx: number, cy: number) => {
      if (!activeDraft) return;
      const next = clampPlot(
        cx - previewDragOffsetRef.current.dx,
        cy - previewDragOffsetRef.current.dy,
        activeDraft.w,
        activeDraft.h,
      );
      setPreviewPos({ x: next.x, y: next.y });
    },
    [activeDraft],
  );

  const onPreviewDragEnd = useCallback(() => {
    // Position already snapped cell-by-cell in previewPos
  }, []);

  const resumeLatestDraft = useCallback(() => {
    if (!drafts.length) return;
    const latest = drafts[drafts.length - 1];
    setPlacing(false);
    setSelectedPlot(null);
    setActiveDraftId(latest.id);
    setPreviewPos({ x: latest.x, y: latest.y });
    setMoveMode(false);
    setCommitError("");
    setFocusTarget({ x: latest.x, y: latest.y, w: latest.w, h: latest.h, nonce: Date.now() });
  }, [drafts]);

  const selectDraftTab = useCallback(
    (draft: PreviewDraft) => {
      setActiveDraftId(draft.id);
      setCommitError("");
      setPreviewPos((prev) => {
        if (!prev) return { x: draft.x, y: draft.y };
        const clamped = clampPlot(prev.x, prev.y, draft.w, draft.h);
        return { x: clamped.x, y: clamped.y };
      });
    },
    [],
  );

  const openTryAnother = useCallback(() => {
    if (!activeDraft || !currentPreviewPlot || viewer.triesLeft <= 0) return;
    setError("");
    setCommitError("");
    setMoveMode(false);
    setSelectedPlot({
      x: currentPreviewPlot.x,
      y: currentPreviewPlot.y,
      w: activeDraft.w,
      h: activeDraft.h,
    });
    setPrompt(activeDraft.prompt);
    setAuthorName(activeDraft.handle || "");
    setDedication(activeDraft.dedication || "");
  }, [activeDraft, currentPreviewPlot, viewer.triesLeft]);

  const plotBlocked = useMemo(() => {
    const p = hoverPlot || selectedPlot;
    if (!p) return false;
    return occupied(tiles, p.x, p.y, p.w, p.h);
  }, [hoverPlot, selectedPlot, tiles]);

  const previewWidget = async () => {
    if (!selectedPlot || busy) return;
    setBusy(true);
    setGenDone(false);
    setError("");
    setCommitError("");
    setStage("Drawing widget");
    try {
      if (!fpRef.current) fpRef.current = await fingerprint();
      const res = await fetch("/api/preview", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/x-ndjson",
        },
        body: JSON.stringify({
          prompt,
          ...selectedPlot,
          aesthetic: "auto",
          styleHint: styleHint.trim() || undefined,
          authorName: authorName.trim() || undefined,
          dedication: dedication.trim() || undefined,
          holdId,
          fingerprint: fpRef.current,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Could not generate preview.");
        setBusy(false);
        return;
      }
      const reader = res.body?.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let createdDraft: PreviewDraft | null = null;
      let nextViewer: ViewerState | null = null;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const chunks = buf.split("\n");
          buf = chunks.pop() || "";
          for (const line of chunks) {
            if (!line.trim()) continue;
            const msg = JSON.parse(line) as {
              stage?: string;
              ok?: boolean;
              error?: string;
              draft?: PreviewDraft;
              viewer?: ViewerState;
            };
            if (msg.stage) setStage(msg.stage);
            if (msg.ok === false) setError(msg.error || "That one did not pass. Try again.");
            if (msg.ok && msg.draft) createdDraft = msg.draft;
            if (msg.viewer) nextViewer = msg.viewer;
          }
        }
      }
      if (createdDraft) {
        setGenDone(true);
        await new Promise((r) => setTimeout(r, 520));
        setDrafts((prev) => [...prev.filter((d) => d.id !== createdDraft!.id), createdDraft!]);
        setActiveDraftId(createdDraft.id);
        setPreviewPos({ x: createdDraft.x, y: createdDraft.y });
        setSelectedPlot(null);
        setHoldId(null);
        setMoveMode(false);
        if (nextViewer) {
          setViewer(nextViewer);
        } else {
          setViewer((prev) => {
            const triesUsed = Math.min(prev.triesMax, prev.triesUsed + 1);
            return { ...prev, triesUsed, triesLeft: Math.max(0, prev.triesMax - triesUsed) };
          });
        }
        setFocusTarget({
          x: createdDraft.x,
          y: createdDraft.y,
          w: createdDraft.w,
          h: createdDraft.h,
          nonce: Date.now(),
        });
      }
    } catch {
      setError("Network error while building preview.");
    } finally {
      setBusy(false);
      setGenDone(false);
      setStage("");
    }
  };

  const commitActiveDraft = async () => {
    if (!activeDraft || !currentPreviewPlot || previewBlocked || commitBusy) return;
    setCommitBusy(true);
    setCommitError("");
    try {
      if (!fpRef.current) fpRef.current = await fingerprint();
      const res = await fetch("/api/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftId: activeDraft.id,
          x: currentPreviewPlot.x,
          y: currentPreviewPlot.y,
          handle: activeDraft.handle,
          dedication: activeDraft.dedication,
          fingerprint: fpRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        tile?: { id: string };
        viewer?: ViewerState;
      };
      if (!res.ok || !data.ok || !data.tile?.id) {
        setCommitError(data.error || "Could not lock in tile.");
        return;
      }
      const lockedId = data.tile.id;
      setActiveDraftId(null);
      setPreviewPos(null);
      setDrafts([]);
      setMoveMode(false);
      setPrompt("");
      setStyleHint("");
      setAuthorName("");
      setDedication("");
      if (data.viewer) setViewer(data.viewer);
      setJustLockedId(lockedId);
      await loadGrid();
      await openInspect(lockedId, true);
    } catch {
      setCommitError("Network error while locking in tile.");
    } finally {
      setCommitBusy(false);
    }
  };

  const freeMaxCells = viewer.freeMaxCells ?? 4;
  const shopOpen = Boolean(viewer.stripeEnabled);
  const claimsExhausted = viewer.claimsLeft <= 0;

  const startCheckout = async (
    kind: "tries_5" | "extra_plot" | "big_plot",
    lock?: { draft: PreviewDraft; x: number; y: number },
  ) => {
    if (checkoutBusy) return;
    setCheckoutBusy(true);
    setCommitError("");
    setError("");
    try {
      if (!fpRef.current) fpRef.current = await fingerprint();
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          draftId: lock?.draft.id,
          x: lock?.x,
          y: lock?.y,
          handle: lock?.draft.handle ?? undefined,
          dedication: lock?.draft.dedication ?? undefined,
          fingerprint: fpRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        const msg = data.error || "Could not open checkout.";
        if (lock) setCommitError(msg);
        else setError(msg);
        setCheckoutBusy(false);
        return;
      }
      try {
        if (lock) sessionStorage.setItem("f27_pending_lock", lock.draft.id);
      } catch {}
      window.location.assign(data.url);
    } catch {
      if (lock) setCommitError("Network error while opening checkout.");
      else setError("Network error while opening checkout.");
      setCheckoutBusy(false);
    }
  };

  const lockButtonFor = (draft: PreviewDraft) => {
    const cells = draft.w * draft.h;
    if (cells > freeMaxCells && shopOpen) return { label: `Pay $${cells} & lock in`, kind: "big_plot" as const };
    if (cells <= freeMaxCells && claimsExhausted && shopOpen) return { label: "Pay $5 & lock in", kind: "extra_plot" as const };
    return { label: "Lock in forever", kind: null };
  };

  const onLockClick = () => {
    if (!activeDraft || !currentPreviewPlot) return;
    const b = lockButtonFor(activeDraft);
    if (b.kind) {
      void startCheckout(b.kind, { draft: activeDraft, x: currentPreviewPlot.x, y: currentPreviewPlot.y });
      return;
    }
    void commitActiveDraft();
  };

  // Returning from Stripe Checkout: confirm the payment, fulfil it, then clean the URL.
  useEffect(() => {
    if (checkoutHandledRef.current) return;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("checkout");
    if (!status) return;
    checkoutHandledRef.current = true;
    const sessionId = url.searchParams.get("session_id") || "";
    const cleanUrl = () => {
      url.searchParams.delete("checkout");
      url.searchParams.delete("session_id");
      const q = url.searchParams.toString();
      window.history.replaceState({}, "", url.pathname + (q ? `?${q}` : "") + url.hash);
    };
    if (status !== "success" || !sessionId) {
      cleanUrl();
      if (status === "cancel") setCheckoutNote("Checkout cancelled. Nothing was charged.");
      return;
    }
    (async () => {
      setCheckoutNote("Confirming your payment...");
      try {
        if (!fpRef.current) fpRef.current = await fingerprint();
        const res = await fetch("/api/checkout/confirm", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionId, fingerprint: fpRef.current }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          kind?: string;
          alreadyFulfilled?: boolean;
          tile?: { id: string } | null;
          lockError?: string | null;
          draftId?: string | null;
          viewer?: ViewerState;
        };
        cleanUrl();
        if (!res.ok || !data.ok) {
          setCheckoutNote(data.error || "Could not confirm your payment.");
          return;
        }
        if (data.viewer) setViewer(data.viewer);
        if (data.tile?.id) {
          setActiveDraftId(null);
          setPreviewPos(null);
          setDrafts([]);
          setMoveMode(false);
          setSelectedPlot(null);
          setPrompt("");
          setJustLockedId(data.tile.id);
          await loadGrid();
          await openInspect(data.tile.id, true);
          setCheckoutNote(
            data.kind === "extra_plot"
              ? "Payment received. Your plot is locked in, and 3 tries are added."
              : "Payment received. Your plot is locked in forever.",
          );
          return;
        }
        await loadGrid();
        if (data.lockError && data.draftId) {
          initializedDraftsRef.current = true;
          setActiveDraftId(data.draftId);
          setCheckoutNote(`Payment received. ${data.lockError}`);
          return;
        }
        if (data.kind === "tries_5") {
          setCheckoutNote("Payment received. 5 more tries added.");
        } else if (data.kind === "extra_plot") {
          setCheckoutNote("Payment received. Another plot and 3 tries added.");
        } else {
          setCheckoutNote("Payment received.");
        }
        if (data.draftId) {
          initializedDraftsRef.current = true;
          setActiveDraftId(data.draftId);
        }
      } catch {
        cleanUrl();
        setCheckoutNote("Network error while confirming your payment.");
      }
    })();
  }, [loadGrid, openInspect]);

  useEffect(() => {
    if (!checkoutNote || checkoutNote === "Confirming your payment...") return;
    const id = window.setTimeout(() => setCheckoutNote(""), 9000);
    return () => window.clearTimeout(id);
  }, [checkoutNote]);

  const handleUpvote = () => {
    if (!activeTile) return;
    const tileId = activeTile.id;
    if (upvotedIds.has(tileId)) return;

    const nextSet = new Set(upvotedIds);
    nextSet.add(tileId);
    setUpvotedIds(nextSet);
    try {
      localStorage.setItem("f27_upvoted_ids", JSON.stringify([...nextSet]));
    } catch {}

    setActiveTile((prev) => (prev && prev.id === tileId ? { ...prev, upvotes: prev.upvotes + 1 } : prev));
    setTiles((prev) =>
      prev.map((t) => (t.id === tileId ? { ...t, upvotes: t.upvotes + 1 } : t)),
    );

    void fetch(`/api/tiles/${tileId}/upvote`, { method: "POST" })
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as { upvotes?: number };
        if (typeof data.upvotes === "number") {
          setActiveTile((prev) => (prev && prev.id === tileId ? { ...prev, upvotes: data.upvotes! } : prev));
          setTiles((prev) =>
            prev.map((t) => (t.id === tileId ? { ...t, upvotes: data.upvotes! } : t)),
          );
        }
      })
      .catch(() => {});
  };

  const handleCopyLink = async () => {
    if (!activeTile) return;
    const url = `${window.location.origin}/?tile=${activeTile.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTile || !noteBody.trim() || noteBusy) return;
    setNoteBusy(true);
    setNoteError("");
    try {
      const r = await fetch(`/api/tiles/${activeTile.id}/notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ author: noteAuthor.trim(), body: noteBody.trim() }),
      });
      const data = (await r.json()) as { ok?: boolean; note?: TileNote; error?: string };
      if (!r.ok || !data.note) {
        setNoteError(data.error || "Could not save note.");
      } else {
        setActiveTile((prev) => (prev ? { ...prev, notes: [data.note!, ...prev.notes] } : prev));
        setNoteBody("");
      }
    } catch {
      setNoteError("Could not save note.");
    } finally {
      setNoteBusy(false);
    }
  };

  const inActivePreview = Boolean(activeDraft && currentPreviewPlot && !selectedPlot);
  const idleBottomCta =
    !placing &&
    !selectedPlot &&
    !inActivePreview &&
    !activeTile &&
    (viewer.claimsLeft > 0 || shopOpen);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh", width: "100vw", overflow: "hidden" }}>
      <MerryShipmasStrip />

      {/* Pixel-Aligned 56px Main Header */}
      <header
        className="f27-header"
        style={{
          flex: "0 0 auto",
          height: 56,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          padding: "0 20px",
          borderBottom: "1px solid var(--hairline)",
          background: "var(--surface)",
          zIndex: 30,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 36, minWidth: 0 }}>
          <button
            type="button"
            data-f27-logo="true"
            title="Tap for a winter surprise"
            aria-label="FOREVER27 2027, tap for a winter surprise"
            className="f27-logo"
            onClick={() => window.dispatchEvent(new CustomEvent(WINTER_EVENT))}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              textDecoration: "none",
              color: "var(--ink)",
              border: 0,
              padding: 0,
              margin: 0,
              background: "transparent",
              cursor: "pointer",
              font: "inherit",
              height: 36,
              lineHeight: 1,
            }}
          >
            <span
              style={{
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "-0.02em",
                lineHeight: 1,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              FOREVER27
            </span>
            <span
              className="doto"
              style={{
                fontSize: 16,
                lineHeight: 1,
                color: "var(--accent)",
                display: "inline-flex",
                alignItems: "center",
                transform: "translateY(0.5px)",
              }}
            >
              2027
            </span>
          </button>
          <span
            aria-hidden="true"
            style={{ width: 1, height: 16, background: "var(--hairline)", flexShrink: 0 }}
          />
          <div className="f27-counts" style={{ display: "inline-flex", alignItems: "center", gap: 12, height: 36 }}>
            <span className="mono" style={{ color: "var(--ink-2)", lineHeight: 1, whiteSpace: "nowrap" }}>
              {counts.tiles} TILES
            </span>
            <span className="mono" style={{ color: "var(--ink-3)", lineHeight: 1, whiteSpace: "nowrap" }}>
              {counts.cellsLeft.toLocaleString()} CELLS LEFT
            </span>
            <span
              aria-hidden="true"
              className="hidden xl:inline-block"
              style={{ width: 1, height: 14, background: "var(--hairline)", flexShrink: 0 }}
            />
            <span
              className="mono hidden xl:inline"
              data-howto-hint="true"
              style={{ color: "var(--ink-3)", lineHeight: 1, whiteSpace: "nowrap" }}
            >
              PICK A PLOT, PROMPT A WIDGET, NO SIGN-IN, STAYS FOREVER
            </span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, height: 36 }}>
          {/* Theme Switcher (exact 36px height) */}
          <div
            className="f27-theme"
            style={{
              display: "inline-flex",
              alignItems: "center",
              height: 36,
              padding: 3,
              borderRadius: 8,
              background: "var(--surface-alt)",
              border: "1px solid var(--hairline)",
              gap: 2,
            }}
          >
            {(["system", "light", "dark"] as Theme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => changeTheme(t)}
                className="mono"
                style={{
                  border: 0,
                  height: 28,
                  padding: "0 10px",
                  borderRadius: 6,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  lineHeight: 1,
                  background: theme === t ? "var(--surface)" : "transparent",
                  color: theme === t ? "var(--ink)" : "var(--ink-3)",
                  boxShadow: theme === t ? "var(--elev-1)" : "none",
                }}
              >
                {t}
              </button>
            ))}
          </div>

          {(placing || inActivePreview) && (
          <button
            type="button"
            data-header-cancel="true"
            onClick={() => {
              if (inActivePreview) {
                setActiveDraftId(null);
                setMoveMode(false);
                setCommitError("");
                return;
              }
              setSelectedPlot(null);
              setPlacing((p) => !p);
            }}
            style={{
              border: 0,
              borderRadius: 8,
              height: 36,
              padding: 0,
              width: 116,
              flex: "0 0 116px",
              whiteSpace: "nowrap",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
              fontWeight: 600,
              fontSize: 13,
              background: placing || inActivePreview ? "var(--ink)" : "var(--accent)",
              color: placing || inActivePreview ? "var(--bg)" : "#fff",
            }}
          >
            Cancel
          </button>
          )}
        </div>
      </header>

      {/* Sorta-Grade Clamped 52x39 (2,027 Playable Cells) Spatial Board */}
      <SpatialBoard
        cols={GRID_COLS}
        rows={GRID_ROWS}
        placing={placing}
        initialCluster={STARTER_CLUSTER}
        focusTarget={focusTarget}
        hoverPlot={hoverPlot}
        selectedPlot={selectedPlot}
        plotBlocked={plotBlocked}
        onCellPointerDown={onCellPointerDown}
        onCellPointerMove={onCellPointerMove}
        onCellPointerUp={onCellPointerUp}
        onPreviewDragStart={onPreviewDragStart}
        onPreviewDragMove={onPreviewDragMove}
        onPreviewDragEnd={onPreviewDragEnd}
      >
        {tiles.map((tile) => {
          const left = tile.x * STEP;
          const top = tile.y * STEP;
          const width = tile.w * STEP - GAP;
          const height = tile.h * STEP - GAP;
          const html = htmlMap[tile.id];
          return (
            <div
              key={tile.id}
              data-tile-interactive="true"
              className="tile"
              style={{ left, top, width, height }}
            >
              {html ? (
                <iframe
                  sandbox="allow-scripts"
                  srcDoc={withTouchBridge(html)}
                  title={tile.title}
                  loading="lazy"
                />
              ) : (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--ink-3)",
                    fontSize: 11,
                  }}
                >
                  {tile.title}
                </div>
              )}
              <button
                type="button"
                className="expand"
                aria-label="Inspect widget"
                title="Inspect widget"
                onClick={(e) => {
                  e.stopPropagation();
                  openInspect(tile.id);
                }}
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="7" cy="7" r="4.5" />
                  <line x1="10.5" y1="10.5" x2="14" y2="14" />
                </svg>
              </button>
            </div>
          );
        })}

        {/* Live Interactive Preview Tile on the Wall */}
        {inActivePreview && activeDraft && currentPreviewPlot && (
          <div
            data-preview-tile="true"
            data-preview-interactive="true"
            style={{
              position: "absolute",
              left: currentPreviewPlot.x * STEP,
              top: currentPreviewPlot.y * STEP,
              width: currentPreviewPlot.w * STEP - GAP,
              height: currentPreviewPlot.h * STEP - GAP,
              zIndex: 25,
              borderRadius: 10,
              outline: previewBlocked ? "2.5px dashed var(--bad)" : "2.5px dashed var(--accent)",
              outlineOffset: 3,
              boxShadow: previewBlocked
                ? "0 0 0 5px color-mix(in srgb, var(--bad) 16%, transparent), var(--elev-3)"
                : "0 0 0 5px color-mix(in srgb, var(--accent) 18%, transparent), var(--elev-3)",
              background: "var(--surface)",
            }}
          >
            {/* Slim top drag handle bar (always draggable without blocking clicks inside the widget) */}
            <div
              data-preview-drag-handle="true"
              style={{
                position: "absolute",
                left: 0,
                top: -30,
                height: 24,
                padding: "0 8px 0 4px",
                borderRadius: 999,
                background: "var(--surface)",
                border: previewBlocked ? "1px solid var(--bad)" : "1px solid var(--accent)",
                boxShadow: "var(--elev-2)",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                cursor: "grab",
                whiteSpace: "nowrap",
                zIndex: 28,
              }}
            >
              <span
                className="mono"
                style={{
                  background: previewBlocked ? "var(--bad)" : "var(--accent)",
                  color: "#fff",
                  borderRadius: 999,
                  padding: "2px 7px",
                  fontSize: 9,
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                PREVIEW
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 10,
                  color: previewBlocked ? "var(--bad)" : "var(--ink-2)",
                  lineHeight: 1,
                }}
              >
                {previewBlocked
                  ? "Overlaps tile, drag to open spot"
                  : `Drag to move  ${coordLabel(currentPreviewPlot.x, currentPreviewPlot.y)}`}
              </span>
            </div>

            {/* Live interactive widget iframe */}
            <div style={{ width: "100%", height: "100%", borderRadius: 10, overflow: "hidden", position: "relative" }}>
              <iframe
                key={activeDraft.id}
                sandbox="allow-scripts"
                srcDoc={withTouchBridge(activeDraft.html)}
                title={activeDraft.title}
                style={{ width: "100%", height: "100%", border: 0, display: "block" }}
              />

              {/* Full-surface drag overlay when Move mode is toggled on */}
              {moveMode && (
                <div
                  data-preview-drag-handle="true"
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: previewBlocked
                      ? "color-mix(in srgb, var(--bad) 16%, transparent)"
                      : "color-mix(in srgb, var(--accent) 12%, transparent)",
                    cursor: "grab",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      padding: "5px 10px",
                      borderRadius: 999,
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      color: "var(--ink)",
                      fontSize: 11,
                      boxShadow: "var(--elev-2)",
                    }}
                  >
                    Drag to move plot
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </SpatialBoard>

      {checkoutNote && (
        <div
          role="status"
          aria-live="polite"
          data-checkout-note="true"
          style={{
            position: "fixed",
            top: 72,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 70,
            padding: "9px 16px",
            borderRadius: 999,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            boxShadow: "var(--elev-2)",
            color: "var(--ink)",
            fontSize: 13,
            fontWeight: 500,
            maxWidth: "calc(100vw - 24px)",
            textAlign: "center",
          }}
        >
          {checkoutNote}
        </div>
      )}

      {/* Hero bottom-center CTA, vertically centered with the bottom-right zoom pill */}
      {idleBottomCta && (
        <button
          type="button"
          className="f27-cta"
          data-bottom-cta={claimsExhausted ? "claim-another" : "pick"}
          disabled={claimsExhausted && checkoutBusy}
          onClick={() => {
            if (claimsExhausted) {
              void startCheckout("extra_plot");
              return;
            }
            setSelectedPlot(null);
            setPlacing(true);
          }}
        >
          {!claimsExhausted && (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: "0 0 auto" }}>
              <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          )}
          <span>
            {claimsExhausted ? (checkoutBusy ? "Opening checkout..." : "Claim another plot ($5)") : "Pick a plot"}
          </span>
        </button>
      )}

      {/* Floating bottom-center pick pill (only in Pick mode, hidden while composer or preview is open) */}
      {placing && !selectedPlot && !inActivePreview && (
        <div
          role="status"
          aria-live="polite"
          data-pick-pill="true"
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 30,
            pointerEvents: drafts.length > 0 ? "auto" : "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            height: 42,
            padding: "0 6px 0 16px",
            borderRadius: 999,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            boxShadow: "var(--elev-2)",
            whiteSpace: "nowrap",
            maxWidth: "calc(100vw - 24px)",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              background: viewer.claimsLeft === 0 ? "var(--ink-4)" : "var(--accent)",
              boxShadow:
                viewer.claimsLeft === 0
                  ? "none"
                  : "0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent)",
              flex: "0 0 auto",
            }}
          />
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>
            {claimsExhausted
              ? shopOpen
                ? "Free plot used. Pick a bigger plot at $1 per cell"
                : "You already locked in your forever tile"
              : "Drag empty cells to claim a plot, no sign-in, 3 preview tries"}
          </span>
          <span
            className="mono"
            data-claims-left="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              height: 30,
              padding: "0 12px",
              borderRadius: 999,
              background: "var(--surface-alt)",
              border: "1px solid var(--hairline)",
              color: viewer.claimsLeft === 0 || viewer.triesLeft === 0 ? "var(--ink-3)" : "var(--ink)",
              fontSize: 12,
              letterSpacing: "0.02em",
              textTransform: "none",
            }}
          >
            {viewer.claimsLeft === 0 ? "0 left" : triesLabel(viewer.triesLeft)}
          </span>
          {claimsExhausted && shopOpen && (
            <button
              type="button"
              data-buy-extra-plot="true"
              disabled={checkoutBusy}
              onClick={() => void startCheckout("extra_plot")}
              style={{
                border: 0,
                height: 30,
                padding: "0 12px",
                borderRadius: 999,
                background: "var(--accent)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                cursor: checkoutBusy ? "default" : "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {checkoutBusy ? "Opening checkout..." : "Claim another plot ($5)"}
            </button>
          )}
          {drafts.length > 0 && (viewer.claimsLeft > 0 || shopOpen) && (
            <button
              type="button"
              onClick={resumeLatestDraft}
              style={{
                border: 0,
                height: 30,
                padding: "0 12px",
                borderRadius: 999,
                background: "var(--accent)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Resume preview
            </button>
          )}
        </div>
      )}

      {/* Subtle Resume Preview pill when user has uncommitted drafts and exited preview mode */}
      {!placing && !selectedPlot && !inActivePreview && drafts.length > 0 && (viewer.claimsLeft > 0 || shopOpen) && (
        <div
          data-resume-pill="true"
          style={{
            position: "fixed",
            bottom: activeTile ? 20 : 72,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 30,
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            height: 42,
            padding: "0 6px 0 16px",
            borderRadius: 999,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            boxShadow: "var(--elev-2)",
            whiteSpace: "nowrap",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 500, color: "var(--ink)" }}>
            {drafts.length === 1 ? "1 preview draft ready" : `${drafts.length} preview drafts ready`}
          </span>
          <button
            type="button"
            onClick={resumeLatestDraft}
            style={{
              border: 0,
              height: 30,
              padding: "0 14px",
              borderRadius: 999,
              background: "var(--accent)",
              color: "#fff",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Resume preview
          </button>
        </div>
      )}

      {/* Floating bottom-center Preview Dock (Try switcher + Try another + Move + Lock in forever) */}
      {inActivePreview && activeDraft && currentPreviewPlot && (
        <div
          data-preview-dock="true"
          style={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 45,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            maxWidth: "calc(100vw - 24px)",
          }}
        >
          {(previewBlocked || commitError) && (
            <div
              role="alert"
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                background: "var(--surface)",
                border: "1px solid var(--bad)",
                color: "var(--bad)",
                fontSize: 12,
                fontWeight: 600,
                boxShadow: "var(--elev-2)",
              }}
            >
              {commitError || "That spot overlaps an existing tile. Drag your preview to an open plot."}
            </div>
          )}

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 6,
              padding: 6,
              borderRadius: 999,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              boxShadow: "var(--elev-3)",
            }}
          >
            {/* Try switcher tabs */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 2,
                padding: 2,
                borderRadius: 999,
                background: "var(--surface-alt)",
                border: "1px solid var(--hairline)",
              }}
            >
              {drafts.map((d, idx) => {
                const selected = d.id === activeDraft.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    data-try-tab={idx + 1}
                    onClick={() => selectDraftTab(d)}
                    className="mono"
                    style={{
                      border: 0,
                      height: 30,
                      padding: "0 12px",
                      borderRadius: 999,
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: selected ? 700 : 500,
                      textTransform: "none",
                      background: selected ? "var(--ink)" : "transparent",
                      color: selected ? "var(--bg)" : "var(--ink-2)",
                    }}
                  >
                    Try {idx + 1}
                  </button>
                );
              })}
            </div>

            {viewer.triesLeft <= 0 && shopOpen && (
              <button
                type="button"
                data-buy-tries="true"
                disabled={checkoutBusy}
                onClick={() => void startCheckout("tries_5")}
                style={{
                  border: "1px solid var(--border)",
                  height: 34,
                  padding: "0 14px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  color: "var(--ink)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: checkoutBusy ? "default" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {checkoutBusy ? "Opening checkout..." : "Get 5 more tries ($3)"}
              </button>
            )}

            {viewer.triesLeft > 0 && (
              <button
                type="button"
                data-try-another="true"
                onClick={openTryAnother}
                style={{
                  border: "1px solid var(--border)",
                  height: 34,
                  padding: "0 14px",
                  borderRadius: 999,
                  background: "var(--surface-alt)",
                  color: "var(--ink)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                Try another ({viewer.triesLeft} left)
              </button>
            )}

            <button
              type="button"
              data-move-toggle="true"
              aria-pressed={moveMode}
              onClick={() => setMoveMode((m) => !m)}
              style={{
                border: moveMode ? "1px solid var(--accent)" : "1px solid var(--border)",
                height: 34,
                padding: "0 14px",
                borderRadius: 999,
                background: moveMode ? "color-mix(in srgb, var(--accent) 14%, var(--surface))" : "var(--surface-alt)",
                color: moveMode ? "var(--accent)" : "var(--ink)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {moveMode ? "Done moving" : "Move"}
            </button>

            <button
              type="button"
              data-lock-forever="true"
              disabled={previewBlocked || commitBusy}
              title={previewBlocked ? "Move your preview to an open plot first" : "Publish this widget permanently"}
              onClick={onLockClick}
              style={{
                border: 0,
                height: 34,
                padding: "0 18px",
                borderRadius: 999,
                background: "var(--accent)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: previewBlocked || commitBusy ? "default" : "pointer",
                opacity: previewBlocked || commitBusy ? 0.5 : 1,
                whiteSpace: "nowrap",
              }}
            >
              {commitBusy || checkoutBusy ? (checkoutBusy ? "Opening checkout..." : "Locking in...") : lockButtonFor(activeDraft).label}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveDraftId(null);
                setMoveMode(false);
                setCommitError("");
              }}
              style={{
                border: "1px solid var(--hairline)",
                height: 34,
                padding: "0 12px",
                borderRadius: 999,
                background: "transparent",
                color: "var(--ink-3)",
                fontSize: 12,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Unconstrained Composer Drawer */}
      {selectedPlot && (
        <div
          className="f27-composer"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 20,
            transform: "translateX(-50%)",
            width: "min(640px, calc(100vw - 24px))",
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 14,
            boxShadow: "var(--elev-3)",
            padding: 16,
            zIndex: 50,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div className="f27-composer-top" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className="mono" style={{ padding: "4px 8px", borderRadius: 5, background: "var(--surface-alt)", color: "var(--ink)" }}>
                {plotLabel(selectedPlot.x, selectedPlot.y, selectedPlot.w, selectedPlot.h)}
              </span>
              <div style={{ display: "flex", gap: 4 }}>
                {PRESETS.map((pr) => {
                  const active = selectedPlot.w === pr.w && selectedPlot.h === pr.h;
                  const cells = pr.w * pr.h;
                  const paid = shopOpen && cells > freeMaxCells;
                  return (
                    <button
                      key={pr.label}
                      type="button"
                      className="mono"
                      data-size-pill={pr.label}
                      title={paid ? pr.label + " plot, $" + cells + " to lock in" : pr.label + " plot"}
                      onClick={() => {
                        const next = clampPlot(selectedPlot.x, selectedPlot.y, pr.w, pr.h);
                        if (!occupied(tiles, next.x, next.y, next.w, next.h)) holdPlot(next);
                      }}
                      style={{
                        border: "1px solid var(--hairline)",
                        background: active ? "var(--ink)" : "transparent",
                        color: active ? "var(--bg)" : "var(--ink-3)",
                        borderRadius: 4,
                        padding: "3px 7px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "baseline",
                        gap: 5,
                      }}
                    >
                      <span>{pr.label}</span>
                      {paid && (
                        <span
                          data-size-price={pr.label}
                          style={{
                            fontSize: "0.85em",
                            opacity: 0.7,
                            fontWeight: 600,
                          }}
                        >
                          ${cells}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close composer"
              onClick={() => {
                setSelectedPlot(null);
                setError("");
              }}
              style={{
                border: "1px solid var(--hairline)",
                background: "var(--surface-alt)",
                borderRadius: 7,
                width: 28,
                height: 28,
                cursor: "pointer",
                fontSize: 13,
                color: "var(--ink-2)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              x
            </button>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <span className="mono" style={{ color: "var(--ink-2)" }}>Your widget</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="What should live on this plot forever?"
              rows={2}
              maxLength={800}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--surface-alt)",
                resize: "none",
                fontSize: 14,
              }}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <span className="mono" style={{ color: "var(--ink-2)" }}>In the style of (optional)</span>
            <input
              type="text"
              value={styleHint}
              onChange={(e) => setStyleHint(e.target.value)}
              placeholder="Liquid Glass, pixel art, Braun, 90s Win95, risograph..."
              maxLength={100}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 7,
                border: "1px solid var(--hairline)",
                background: "var(--surface-alt)",
                fontSize: 13,
              }}
            />
          </label>

          {/* Labeled Commemoration Row */}
          <div className="f27-composer-names" style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
              <span className="mono" style={{ color: "var(--ink-3)" }}>Your name or @handle (optional)</span>
              <input
                type="text"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder="@yourhandle"
                maxLength={32}
                style={{
                  padding: "8px 10px",
                  borderRadius: 7,
                  border: "1px solid var(--hairline)",
                  background: "var(--surface-alt)",
                  fontSize: 12,
                }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
              <span className="mono" style={{ color: "var(--ink-3)" }}>Dedication (optional)</span>
              <input
                type="text"
                value={dedication}
                onChange={(e) => setDedication(e.target.value)}
                placeholder="For London, Dec 2026"
                maxLength={100}
                style={{
                  padding: "8px 10px",
                  borderRadius: 7,
                  border: "1px solid var(--hairline)",
                  background: "var(--surface-alt)",
                  fontSize: 12,
                }}
              />
            </label>
          </div>

          <div className="f27-composer-foot" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingTop: 2 }}>
            <span style={{ fontSize: 12, color: error ? "var(--bad)" : "var(--ink-3)" }}>
              {error ||
                (busy
                  ? ""
                  : claimsExhausted && !shopOpen
                    ? "You already locked in your forever tile"
                    : viewer.triesLeft === 0
                      ? "All " + viewer.triesMax + " preview tries used"
                      : selectedPlot.w * selectedPlot.h > freeMaxCells && shopOpen
                        ? "$" + (selectedPlot.w * selectedPlot.h) + " to lock in this " + selectedPlot.w + "x" + selectedPlot.h + ", $1 per cell"
                        : claimsExhausted
                          ? "Preview it, then pay $5 to lock in another plot"
                          : "Preview live on the wall first, then move or lock in forever")}
            </span>
            {viewer.triesLeft <= 0 && shopOpen && !busy ? (
              <button
                type="button"
                data-buy-tries="true"
                disabled={checkoutBusy}
                onClick={() => void startCheckout("tries_5")}
                style={{
                  border: 0,
                  borderRadius: 8,
                  height: 36,
                  padding: "0 18px",
                  fontWeight: 600,
                  fontSize: 13,
                  background: "var(--accent)",
                  color: "#fff",
                  cursor: checkoutBusy ? "default" : "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {checkoutBusy ? "Opening checkout..." : "Get 5 more tries ($3)"}
              </button>
            ) : (
            <button
              type="button"
              data-preview-submit="true"
              disabled={
                busy ||
                !prompt.trim() ||
                plotBlocked ||
                (claimsExhausted && !shopOpen) ||
                viewer.triesLeft === 0
              }
              onClick={previewWidget}
              style={{
                border: 0,
                borderRadius: 8,
                height: 36,
                padding: "0 18px",
                fontWeight: 600,
                fontSize: 13,
                background: "var(--accent)",
                color: "#fff",
                cursor:
                  busy || !prompt.trim() || plotBlocked || (claimsExhausted && !shopOpen) || viewer.triesLeft === 0
                    ? "default"
                    : "pointer",
                opacity:
                  busy || !prompt.trim() || plotBlocked || (claimsExhausted && !shopOpen) || viewer.triesLeft === 0
                    ? 0.5
                    : 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                whiteSpace: "nowrap",
              }}
            >
              {busy ? "Building..." : `Preview widget (${triesLabel(viewer.triesLeft)})`}
            </button>
            )}
          </div>
          {busy && <GenerationProgress elapsedMs={genElapsed} done={genDone} />}
        </div>
      )}

      {/* Inspect Commemorative Plaque Modal */}
      {activeTile && (
        <div
          className="f27-inspector-overlay"
          onClick={closeInspect}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.58)",
            backdropFilter: "blur(6px)",
            zIndex: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            className="f27-inspector"
            role="dialog"
            aria-modal="true"
            aria-label={activeTile.title}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(1140px, 95vw)",
              maxHeight: "92dvh",
              overflowY: "auto",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              boxShadow: "var(--elev-3)",
              padding: 24,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 0.9fr)",
              gap: 24,
            }}
          >
            {/* Left: Live Enlarged Widget */}
            <div className="f27-inspector-stage" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10 }}>
              {(() => {
                const sz = modalPixels(activeTile.w, activeTile.h, 640);
                return (
                  <div
                    className="f27-inspector-widget"
                    style={{
                      ["--f27-ar" as string]: String(activeTile.w / activeTile.h),
                      width: `min(100%, ${sz.width}px, calc(72vh * ${activeTile.w} / ${activeTile.h}))`,
                      maxHeight: "72vh",
                      aspectRatio: `${activeTile.w} / ${activeTile.h}`,
                      borderRadius: 12,
                      overflow: "hidden",
                      border: "1px solid var(--border)",
                      boxShadow: "var(--elev-2)",
                      background: "var(--surface-alt)",
                    }}
                  >
                    <iframe
                      sandbox="allow-scripts"
                      srcDoc={activeTile.html}
                      title={activeTile.title}
                      style={{ width: "100%", height: "100%", border: 0, display: "block" }}
                    />
                  </div>
                );
              })()}
              <div className="f27-inspector-meta" style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="mono" style={{ color: "var(--ink-3)", whiteSpace: "nowrap" }}>
                  {coordLabel(activeTile.x, activeTile.y)}  {activeTile.w}x{activeTile.h}
                </span>
                {justLockedId === activeTile.id && (
                  <span
                    className="mono f27-locked-pill"
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      whiteSpace: "nowrap",
                      background: "color-mix(in srgb, var(--accent) 14%, var(--surface-alt))",
                      color: "var(--accent)",
                      fontWeight: 700,
                      fontSize: 11,
                    }}
                  >
                    Locked in forever
                  </span>
                )}
              </div>
            </div>

            {/* Right: Commemorative Plaque + Guestbook */}
            <div className="f27-inspector-side" style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
              <div className="f27-inspector-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em" }}>
                    {activeTile.title}
                  </h2>
                </div>
                <button
                  type="button"
                  className="f27-inspector-close"
                  aria-label="Close"
                  onClick={closeInspect}
                  style={{
                    border: "1px solid var(--hairline)",
                    background: "var(--surface-alt)",
                    borderRadius: 8,
                    width: 30,
                    height: 30,
                    flexShrink: 0,
                    cursor: "pointer",
                  }}
                >
                  x
                </button>
              </div>

              {/* Creator Stamp Plaque */}
              <div
                className="f27-inspector-plaque"
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--surface-alt)",
                  border: "1px solid var(--hairline)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div className="mono" style={{ color: "var(--ink-2)" }}>
                  {activeTile.authorName
                    ? `Left by ${activeTile.authorName} on ${formatStampDate(activeTile.createdAt)}`
                    : `Left on ${formatStampDate(activeTile.createdAt)}`}
                </div>
                {activeTile.dedication && (
                  <div style={{ fontSize: 14, fontStyle: "italic", color: "var(--ink)" }}>
                    &ldquo;{activeTile.dedication}&rdquo;
                  </div>
                )}
                <div style={{ fontSize: 12, color: "var(--ink-3)" }}>Prompt: {activeTile.prompt}</div>
              </div>

              {/* Live Luxor Sandbox Verification Receipt */}
              <SandboxReceipt tile={activeTile} />

              {/* Action Buttons */}
              <div className="f27-inspector-actions" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {(() => {
                  const isUpvoted = upvotedIds.has(activeTile.id);
                  return (
                    <button
                      type="button"
                      onClick={handleUpvote}
                      aria-pressed={isUpvoted}
                      style={{
                        border: isUpvoted ? "1px solid #ff5a1f" : "1px solid var(--border)",
                        background: isUpvoted ? "#ff5a1f" : "var(--surface-alt)",
                        color: isUpvoted ? "#ffffff" : "var(--ink)",
                        borderRadius: 8,
                        padding: "7px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: isUpvoted ? "default" : "pointer",
                        transition: "background 120ms ease, color 120ms ease, border-color 120ms ease",
                      }}
                    >
                      {isUpvoted ? `▲ Upvoted (${activeTile.upvotes})` : `△ Upvote (${activeTile.upvotes})`}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={handleCopyLink}
                  style={{
                    border: "1px solid var(--border)",
                    background: "var(--surface-alt)",
                    borderRadius: 8,
                    padding: "7px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {copied ? "Copied!" : "Copy link"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadKeepsakePng(activeTile)}
                  style={{
                    border: 0,
                    background: "var(--ink)",
                    color: "var(--bg)",
                    borderRadius: 8,
                    padding: "7px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Download keepsake PNG
                </button>
              </div>

              {/* Permanent Guestbook Marks */}
              <div className="f27-inspector-guestbook" style={{ borderTop: "1px solid var(--hairline)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="mono" style={{ color: "var(--ink-2)" }}>
                  Guestbook marks ({activeTile.notes?.length ?? 0})
                </div>
                <form onSubmit={handleAddNote} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="f27-note-form" style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.75fr) minmax(0, 1.6fr) auto", gap: 6 }}>
                    <input
                      type="text"
                      value={noteAuthor}
                      onChange={(e) => setNoteAuthor(e.target.value)}
                      placeholder="Name"
                      maxLength={28}
                      style={{
                        minWidth: 0,
                        width: "100%",
                        padding: "6px 8px",
                        borderRadius: 6,
                        border: "1px solid var(--border)",
                        background: "var(--surface-alt)",
                        fontSize: 12,
                      }}
                    />
                    <input
                      type="text"
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Leave a 1-line mark..."
                      maxLength={120}
                      style={{
                        minWidth: 0,
                        width: "100%",
                        padding: "6px 8px",
                        borderRadius: 6,
                        border: "1px solid var(--border)",
                        background: "var(--surface-alt)",
                        fontSize: 12,
                      }}
                    />
                    <button
                      type="submit"
                      disabled={noteBusy || !noteBody.trim()}
                      style={{
                        border: 0,
                        borderRadius: 6,
                        padding: "6px 12px",
                        background: "var(--accent)",
                        color: "#fff",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Sign
                    </button>
                  </div>
                  {noteError && <span style={{ fontSize: 11, color: "var(--bad)" }}>{noteError}</span>}
                </form>

                <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                  {activeTile.notes && activeTile.notes.length > 0 ? (
                    activeTile.notes.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: "7px 10px",
                          borderRadius: 7,
                          background: "var(--surface-alt)",
                          fontSize: 12,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span>
                          <strong>{n.author}:</strong> {n.body}
                        </span>
                        <span className="mono" style={{ color: "var(--ink-4)", flexShrink: 0 }}>
                          {formatStampDate(n.createdAt)}
                        </span>
                      </div>
                    ))
                  ) : (
                    <span style={{ fontSize: 12, color: "var(--ink-3)" }}>
                      No marks yet. Be the first to sign this tile.
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
