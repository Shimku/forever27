"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CELL, GAP, STEP, colLabel, coordLabel, plotLabel } from "@/lib/types";
import FestiveLayer from "@/components/FestiveLayer";

export type Plot = { x: number; y: number; w: number; h: number };

export type SpatialBoardProps = {
  cols: number;
  rows: number;
  placing?: boolean;
  initialFocus?: Plot | null;
  initialCluster?: Plot | null;
  focusTarget?: (Plot & { nonce: number }) | null;
  hoverPlot?: Plot | null;
  selectedPlot?: Plot | null;
  plotBlocked?: boolean;
  onCellPointerDown?: (cx: number, cy: number) => void;
  onCellPointerMove?: (cx: number, cy: number) => void;
  onCellPointerUp?: () => void;
  onPreviewDragStart?: (cx: number, cy: number) => void;
  onPreviewDragMove?: (cx: number, cy: number) => void;
  onPreviewDragEnd?: () => void;
  children: React.ReactNode;
};

const MIN_ZOOM = 0.32;
const MAX_ZOOM = 2.4;
const EDGE_PAD = 64;

export default function SpatialBoard({
  cols,
  rows,
  placing = false,
  initialFocus = null,
  initialCluster = null,
  focusTarget = null,
  hoverPlot = null,
  selectedPlot = null,
  plotBlocked = false,
  onCellPointerDown,
  onCellPointerMove,
  onCellPointerUp,
  onPreviewDragStart,
  onPreviewDragMove,
  onPreviewDragEnd,
  children,
}: SpatialBoardProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState({ x: 32, y: 24, zoom: 0.95 });
  const vpRef = useRef(vp);
  vpRef.current = vp;

  const [panning, setPanning] = useState(false);
  const [draggingPreview, setDraggingPreview] = useState(false);
  const previewDraggingRef = useRef(false);
  const panStart = useRef<{ sx: number; sy: number; vx: number; vy: number; pointerId: number } | null>(null);
  // Touch pointers currently down on the board itself (touches that start inside a tile iframe are reported by message).
  const boardTouchPointers = useRef<Set<number>>(new Set());
  // Two-finger pinch state. Touches are keyed per source document: "b:<id>" for the board, "f:<n>:<id>" for iframes.
  const touchSources = useRef<Map<string, Map<number, { x: number; y: number }>>>(new Map());
  const iframeKeys = useRef<WeakMap<Window, string>>(new WeakMap());
  const iframeSeq = useRef(0);
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const pinchLock = useRef(false);
  const blockClickUntil = useRef(0);
  const initialized = useRef(false);

  const boardW = cols * STEP - GAP;
  const boardH = rows * STEP - GAP;

  const clampVp = useCallback(
    (x: number, y: number, zoom: number) => {
      const el = hostRef.current;
      if (!el) return { x, y, zoom };
      const rect = el.getBoundingClientRect();
      const scaledW = boardW * zoom;
      const scaledH = boardH * zoom;

      let cx: number;
      if (scaledW + EDGE_PAD * 2 <= rect.width) {
        cx = Math.round((rect.width - scaledW) / 2);
      } else {
        const minX = rect.width - scaledW - EDGE_PAD;
        const maxX = EDGE_PAD;
        cx = Math.max(minX, Math.min(maxX, x));
      }

      let cy: number;
      if (scaledH + EDGE_PAD * 2 <= rect.height) {
        cy = Math.round((rect.height - scaledH) / 2);
      } else {
        const minY = rect.height - scaledH - EDGE_PAD;
        const maxY = EDGE_PAD;
        cy = Math.max(minY, Math.min(maxY, y));
      }

      return { x: cx, y: cy, zoom };
    },
    [boardW, boardH],
  );

  const fitBoard = useCallback(() => {
    const el = hostRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const scaleX = (rect.width - EDGE_PAD * 2) / boardW;
    const scaleY = (rect.height - EDGE_PAD * 2) / boardH;
    const zoom = Math.max(MIN_ZOOM, Math.min(1.05, Math.min(scaleX, scaleY)));
    const x = Math.round((rect.width - boardW * zoom) / 2);
    const y = Math.round((rect.height - boardH * zoom) / 2);
    setVp(clampVp(x, y, zoom));
  }, [boardW, boardH, clampVp]);

  const focusArea = useCallback(
    (area: Plot, maxZoom = 1.0) => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const areaW = area.w * STEP - GAP;
      const areaH = area.h * STEP - GAP;
      const areaCenterX = area.x * STEP + areaW / 2;
      const areaCenterY = area.y * STEP + areaH / 2;
      const scaleX = (rect.width - 140) / areaW;
      const scaleY = (rect.height - 140) / areaH;
      const zoom = Math.max(0.72, Math.min(maxZoom, Math.min(scaleX, scaleY)));
      const x = Math.round(rect.width / 2 - areaCenterX * zoom);
      const y = Math.round(rect.height / 2 - areaCenterY * zoom);
      setVp(clampVp(x, y, zoom));
    },
    [clampVp],
  );

  // First paint: frame the starter cluster with breathing room, capped at 100%.
  // Short embeds zoom out just enough that every starter tile is fully visible
  // and clear of the bottom zoom pill. Runs once, never touches later pan/zoom.
  const fitCluster = useCallback(
    (cluster: Plot) => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const clusterW = cluster.w * STEP - GAP;
      const clusterH = cluster.h * STEP - GAP;
      const clusterCenterX = cluster.x * STEP + clusterW / 2;
      const clusterCenterY = cluster.y * STEP + clusterH / 2;
      const sidePad = 48;
      const topPad = 40;
      const bottomPad = 72; // clears the floating zoom pill (16px inset + ~38px tall)
      const scaleX = (rect.width - sidePad * 2) / clusterW;
      const scaleY = (rect.height - topPad - bottomPad) / clusterH;
      const fitScale = Math.min(scaleX, scaleY);
      const zoom = Math.max(MIN_ZOOM, Math.min(1, Math.min(1, fitScale)));
      // Stay centred in the board when the cluster already clears the pill,
      // otherwise centre it in the band above the pill.
      const hostCenterY = rect.height / 2;
      const clearsWhenCentred =
        hostCenterY + (clusterH * zoom) / 2 <= rect.height - bottomPad &&
        hostCenterY - (clusterH * zoom) / 2 >= topPad;
      const bandCenterY = clearsWhenCentred
        ? hostCenterY
        : topPad + (rect.height - topPad - bottomPad) / 2;
      let x = rect.width / 2 - clusterCenterX * zoom;
      let y = bandCenterY - clusterCenterY * zoom;
      const clamped = clampVp(x, y, zoom);
      x = clamped.x;
      y = clamped.y;
      const left = cluster.x * STEP * zoom + x;
      const right = (cluster.x * STEP + clusterW) * zoom + x;
      const top = cluster.y * STEP * zoom + y;
      const bottom = (cluster.y * STEP + clusterH) * zoom + y;
      if (clusterW * zoom <= rect.width - sidePad * 2) {
        if (left < sidePad) x += sidePad - left;
        else if (right > rect.width - sidePad) x -= right - (rect.width - sidePad);
      }
      if (clusterH * zoom <= rect.height - topPad - bottomPad) {
        if (top < topPad) y += topPad - top;
        else if (bottom > rect.height - bottomPad) y -= bottom - (rect.height - bottomPad);
      }
      setVp({ x: Math.round(x), y: Math.round(y), zoom });
    },
    [clampVp],
  );

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      if (initialCluster) {
        fitCluster(initialCluster);
      } else if (initialFocus) {
        focusArea(initialFocus);
      } else {
        fitBoard();
      }
    }
    const onResize = () => {
      setVp((prev) => clampVp(prev.x, prev.y, prev.zoom));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [fitBoard, focusArea, fitCluster, initialFocus, initialCluster, clampVp]);

  useEffect(() => {
    if (!focusTarget) return;
    focusArea(focusTarget, 1.25);
  }, [focusTarget, focusArea]);

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = clientX !== undefined ? clientX - rect.left : rect.width / 2;
      const cy = clientY !== undefined ? clientY - rect.top : rect.height / 2;
      setVp((prev) => {
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        const nx = cx - (cx - prev.x) * ratio;
        const ny = cy - (cy - prev.y) * ratio;
        return clampVp(nx, ny, nextZoom);
      });
    },
    [clampVp],
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const sensitivity = e.ctrlKey || e.metaKey ? 0.008 : 0.0025;
      const factor = Math.exp(-e.deltaY * sensitivity);
      zoomAt(factor, e.clientX, e.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Two-finger pinch to zoom, anchored on the pinch midpoint so the wall point under the fingers
  // stays under them while they pinch and slide. Tile widgets live in sandboxed iframes, whose touch
  // events never reach this document, so each widget forwards its touches with postMessage (see
  // withTouchBridge in GridApp) and they are merged here with the touches that land on the board.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const allTouches = () => {
      const out: { x: number; y: number }[] = [];
      touchSources.current.forEach((m) => m.forEach((t) => out.push(t)));
      return out;
    };

    const pinchGeometry = () => {
      const [a, b] = allTouches();
      const rect = el.getBoundingClientRect();
      return {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mx: (a.x + b.x) / 2 - rect.left,
        my: (a.y + b.y) / 2 - rect.top,
      };
    };

    const applyPinch = () => {
      const prevPinch = pinch.current;
      if (!prevPinch) return;
      const cur = pinchGeometry();
      pinch.current = cur;
      if (cur.dist <= 0 || prevPinch.dist <= 0) return;
      const prev = vpRef.current;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev.zoom * (cur.dist / prevPinch.dist)));
      const ratio = nextZoom / prev.zoom;
      // Board point that sat under the previous midpoint lands under the current midpoint.
      const nx = cur.mx - (prevPinch.mx - prev.x) * ratio;
      const ny = cur.my - (prevPinch.my - prev.y) * ratio;
      const next = clampVp(nx, ny, nextZoom);
      vpRef.current = next;
      setVp(next);
    };

    const sync = () => {
      const count = allTouches().length;
      if (count >= 2) {
        if (!pinchLock.current) {
          pinchLock.current = true;
          // Drop any single-finger pan or drag started by the first finger.
          panStart.current = null;
          setPanning(false);
          if (previewDraggingRef.current) {
            previewDraggingRef.current = false;
            setDraggingPreview(false);
            onPreviewDragEnd?.();
          }
        }
        if (count === 2) {
          if (!pinch.current) pinch.current = pinchGeometry();
          else applyPinch();
        } else {
          // Three or more fingers: hold still and re-baseline when back to two.
          pinch.current = null;
        }
        return;
      }
      pinch.current = null;
      if (count === 0 && pinchLock.current) {
        pinchLock.current = false;
        // Swallow the click some browsers synthesize after the last finger lifts.
        blockClickUntil.current = performance.now() + 450;
      }
      // One finger left after a pinch: keep ignoring it until it lifts, so nothing jumps.
    };

    const setSource = (key: string, list: { id: number; x: number; y: number }[]) => {
      const m = new Map<number, { x: number; y: number }>();
      for (const t of list) m.set(t.id, { x: t.x, y: t.y });
      if (m.size === 0) touchSources.current.delete(key);
      else touchSources.current.set(key, m);
    };

    const fromTouchEvent = (e: TouchEvent) => {
      const list: { id: number; x: number; y: number }[] = [];
      for (let i = 0; i < e.touches.length; i++) {
        const t = e.touches[i];
        list.push({ id: t.identifier, x: t.clientX, y: t.clientY });
      }
      return list;
    };

    const onBoardTouch = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest && target.closest("[data-board-control='true']")) return;
      setSource("board", fromTouchEvent(e));
      // Only cancel while fingers are still down. Cancelling the final touchend would make
      // Chrome skip the click for the next tap as well.
      if ((pinchLock.current || allTouches().length >= 2) && e.touches.length > 0) {
        if (e.cancelable) e.preventDefault();
      }
      sync();
    };

    const onMessage = (e: MessageEvent) => {
      const data = e.data as { __f27touch?: { touches?: { id: number; x: number; y: number }[] } } | null;
      if (!data || typeof data !== "object" || !data.__f27touch || !e.source) return;
      const frame = Array.from(el.querySelectorAll("iframe")).find((f) => f.contentWindow === e.source);
      if (!frame) return;
      const win = e.source as Window;
      let key = iframeKeys.current.get(win);
      if (!key) {
        key = `f:${++iframeSeq.current}`;
        iframeKeys.current.set(win, key);
      }
      // Widget touches are in the iframe's own CSS pixels; map them through its on-screen box,
      // which already includes the board zoom.
      const rect = frame.getBoundingClientRect();
      const sx = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
      const sy = frame.offsetHeight ? rect.height / frame.offsetHeight : 1;
      const raw = Array.isArray(data.__f27touch.touches) ? data.__f27touch.touches : [];
      setSource(
        key,
        raw
          .filter((t) => t && Number.isFinite(t.x) && Number.isFinite(t.y))
          .map((t) => ({
            id: t.id,
            x: rect.left + (t.x + frame.clientLeft) * sx,
            y: rect.top + (t.y + frame.clientTop) * sy,
          })),
      );
      sync();
    };

    const onGesture = (e: Event) => {
      // iOS Safari page pinch gestures over the wall.
      e.preventDefault();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (pinchLock.current || performance.now() < blockClickUntil.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const opts: AddEventListenerOptions = { passive: false };
    el.addEventListener("touchstart", onBoardTouch, opts);
    el.addEventListener("touchmove", onBoardTouch, opts);
    el.addEventListener("touchend", onBoardTouch, opts);
    el.addEventListener("touchcancel", onBoardTouch, opts);
    el.addEventListener("gesturestart", onGesture, opts);
    el.addEventListener("gesturechange", onGesture, opts);
    el.addEventListener("click", onClickCapture, true);
    window.addEventListener("message", onMessage);
    return () => {
      el.removeEventListener("touchstart", onBoardTouch);
      el.removeEventListener("touchmove", onBoardTouch);
      el.removeEventListener("touchend", onBoardTouch);
      el.removeEventListener("touchcancel", onBoardTouch);
      el.removeEventListener("gesturestart", onGesture);
      el.removeEventListener("gesturechange", onGesture);
      el.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("message", onMessage);
    };
  }, [clampVp, onPreviewDragEnd]);

  const toCell = useCallback(
    (clientX: number, clientY: number) => {
      const el = hostRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const bx = (clientX - rect.left - vpRef.current.x) / vpRef.current.zoom;
      const by = (clientY - rect.top - vpRef.current.y) / vpRef.current.zoom;
      const cx = Math.floor(bx / STEP);
      const cy = Math.floor(by / STEP);
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
      return { cx, cy };
    },
    [cols, rows],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (e.pointerType === "touch") {
      boardTouchPointers.current.add(e.pointerId);
      // A second finger, or a finger left over from a pinch, never starts a pan, placement or drag.
      if (pinchLock.current || boardTouchPointers.current.size > 1) return;
    }
    if (target.closest("[data-board-control='true']")) return;
    if (target.closest("[data-preview-drag-handle='true']") && onPreviewDragStart && e.button === 0) {
      const c = toCell(e.clientX, e.clientY);
      if (c) {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        previewDraggingRef.current = true;
        setDraggingPreview(true);
        onPreviewDragStart(c.cx, c.cy);
      }
      return;
    }
    if (target.closest("[data-preview-interactive='true']") && !placing && e.button !== 1) return;
    if (target.closest("[data-tile-interactive='true']") && !placing && e.button !== 1) return;

    if (e.button === 1 || !placing) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPanning(true);
      panStart.current = {
        sx: e.clientX,
        sy: e.clientY,
        vx: vpRef.current.x,
        vy: vpRef.current.y,
        pointerId: e.pointerId,
      };
      return;
    }
    if (placing && onCellPointerDown) {
      const c = toCell(e.clientX, e.clientY);
      if (c) {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onCellPointerDown(c.cx, c.cy);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchLock.current && e.pointerType === "touch") return;
    if (previewDraggingRef.current && onPreviewDragMove) {
      const c = toCell(e.clientX, e.clientY);
      if (c) onPreviewDragMove(c.cx, c.cy);
      return;
    }
    if (panStart.current) {
      if (e.pointerId !== panStart.current.pointerId) return;
      const dx = e.clientX - panStart.current.sx;
      const dy = e.clientY - panStart.current.sy;
      const nextX = panStart.current.vx + dx;
      const nextY = panStart.current.vy + dy;
      setVp((prev) => clampVp(nextX, nextY, prev.zoom));
      return;
    }
    if (placing && onCellPointerMove) {
      const c = toCell(e.clientX, e.clientY);
      if (c) onCellPointerMove(c.cx, c.cy);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") boardTouchPointers.current.delete(e.pointerId);
    if (pinchLock.current && e.pointerType === "touch") {
      // Fingers lifting after a pinch must not commit a plot or end someone else's pan.
      if (panStart.current && panStart.current.pointerId === e.pointerId) {
        panStart.current = null;
        setPanning(false);
      }
      return;
    }
    if (previewDraggingRef.current) {
      previewDraggingRef.current = false;
      setDraggingPreview(false);
      onPreviewDragEnd?.();
      return;
    }
    if (panStart.current) {
      if (e.pointerType === "touch" && e.pointerId !== panStart.current.pointerId) return;
      panStart.current = null;
      setPanning(false);
    }
    if (placing && onCellPointerUp) onCellPointerUp();
  };

  const dotRadius = 1.65 / Math.max(vp.zoom, 0.35);
  const gridDots = useMemo(() => {
    const pts: { x: number; y: number }[] = [];
    for (let x = 0; x <= cols; x++) {
      for (let y = 0; y <= rows; y++) {
        pts.push({ x: x * STEP - GAP / 2, y: y * STEP - GAP / 2 });
      }
    }
    return pts;
  }, [cols, rows]);

  // The hover outline only belongs to pick mode; never show a stale one after Cancel.
  const activePlot = (placing ? hoverPlot : null) || selectedPlot;

  return (
    <div
      ref={hostRef}
      className={`spatial-board ${panning || draggingPreview ? "board-panning" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: "relative",
        flex: "1 1 0",
        minHeight: 0,
        width: "100%",
        height: "100%",
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        cursor: panning || draggingPreview ? "grabbing" : placing ? "crosshair" : "grab",
        background: "var(--bg)",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: boardW,
          height: boardH,
          transform: `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.zoom})`,
          transformOrigin: "0 0",
          willChange: "transform",
        }}
      >
        {/* Column coordinate labels (A..Z, AA..AN) */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: -22,
            width: boardW,
            height: 16,
            pointerEvents: "none",
          }}
        >
          {Array.from({ length: cols }, (_, i) => (
            <span
              key={i}
              className="mono"
              style={{
                position: "absolute",
                left: i * STEP,
                width: CELL,
                textAlign: "center",
                fontSize: 9,
                color: "var(--ink-4)",
              }}
            >
              {colLabel(i)}
            </span>
          ))}
        </div>

        {/* Row coordinate labels */}
        <div
          style={{
            position: "absolute",
            left: -28,
            top: 0,
            width: 22,
            height: boardH,
            pointerEvents: "none",
          }}
        >
          {Array.from({ length: rows }, (_, i) => (
            <span
              key={i}
              className="mono"
              style={{
                position: "absolute",
                top: i * STEP,
                height: CELL,
                width: 22,
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                fontSize: 9,
                color: "var(--ink-4)",
              }}
            >
              {i + 1}
            </span>
          ))}
        </div>

        {/* Crisp Sorta-style grid registration dots & subtle board frame */}
        <svg
          width={boardW + GAP}
          height={boardH + GAP}
          viewBox={`${-GAP / 2} ${-GAP / 2} ${boardW + GAP} ${boardH + GAP}`}
          style={{
            position: "absolute",
            left: -GAP / 2,
            top: -GAP / 2,
            overflow: "visible",
            pointerEvents: "none",
          }}
        >
          <rect
            x={-GAP / 2}
            y={-GAP / 2}
            width={boardW + GAP}
            height={boardH + GAP}
            rx={10}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth={1 / Math.max(vp.zoom, 0.35)}
          />
          {gridDots.map((d, idx) => (
            <circle key={idx} cx={d.x} cy={d.y} r={dotRadius} fill="var(--grid-dot)" />
          ))}
        </svg>

        {/* Tiles layer */}
        {children}

        {/* Active plot selection box */}
        {activePlot && (
          <>
            <div
              className={`plot ${plotBlocked ? "bad" : ""}`}
              style={{
                left: activePlot.x * STEP,
                top: activePlot.y * STEP,
                width: activePlot.w * STEP - GAP,
                height: activePlot.h * STEP - GAP,
              }}
            />
            <div
              className="plot-label mono"
              style={{
                left: activePlot.x * STEP,
                top: activePlot.y * STEP,
              }}
            >
              {plotLabel(activePlot.x, activePlot.y, activePlot.w, activePlot.h)}
              {plotBlocked ? "  TAKEN" : ""}
            </div>
          </>
        )}
      </div>

      {/* Subtle winter snowfall and logo tap surprises */}
      <FestiveLayer />

      {/* Floating Sorta-style zoom controls */}
      <div
        data-board-control="true"
        className="f27-zoom"
        style={{
          position: "absolute",
          right: 16,
          bottom: 16,
          zIndex: 20,
          display: "flex",
          alignItems: "center",
          gap: 4,
          padding: 4,
          borderRadius: 10,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow: "var(--elev-2)",
        }}
      >
        <button
          type="button"
          onClick={() => zoomAt(1 / 1.18)}
          aria-label="Zoom out"
          style={{
            width: 30,
            height: 28,
            border: 0,
            borderRadius: 6,
            background: "transparent",
            cursor: "pointer",
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          -
        </button>
        <button
          type="button"
          onClick={() => setVp((prev) => clampVp(prev.x, prev.y, 1))}
          data-zoom-percent="true"
          className="mono"
          style={{
            height: 28,
            padding: "0 8px",
            border: 0,
            borderRadius: 6,
            background: "var(--surface-alt)",
            cursor: "pointer",
            minWidth: 52,
          }}
        >
          {Math.round(vp.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomAt(1.18)}
          aria-label="Zoom in"
          style={{
            width: 30,
            height: 28,
            border: 0,
            borderRadius: 6,
            background: "transparent",
            cursor: "pointer",
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          +
        </button>
        <div className="f27-zoom-fit" style={{ width: 1, height: 16, background: "var(--hairline)", margin: "0 2px" }} />
        <button
          type="button"
          onClick={fitBoard}
          data-zoom-fit="true"
          className="mono"
          style={{
            height: 28,
            padding: "0 10px",
            border: 0,
            borderRadius: 6,
            background: "transparent",
            cursor: "pointer",
          }}
        >
          Fit
        </button>
      </div>
    </div>
  );
}

export { coordLabel };
