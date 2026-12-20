"use client";

import { useEffect, useRef } from "react";

export const WINTER_EVENT = "f27-winter-surprise";

type Egg = "squirrel" | "bells" | "tree" | "flurry" | "sleigh" | "snowman" | "fireworks";
const EGGS: Egg[] = ["squirrel", "bells", "tree", "flurry", "sleigh", "snowman", "fireworks"];

type Flake = { x: number; y: number; r: number; vy: number; sway: number; phase: number; a: number; rot: number; spin: number };
type Paw = { x: number; y: number; born: number };
type Bell = { x: number; y: number; delay: number };
type Spark = { vx: number; vy: number; life: number; kind: number };
type Surprise = {
  kind: Egg;
  start: number;
  dur: number;
  dir: 1 | -1;
  paws: Paw[];
  lastPaw: number;
  bells: Bell[];
  sparks: Spark[];
  origin: { x: number; y: number };
  trail: { x: number; y: number; born: number; k: number }[];
  rockets: Rocket[];
  booms: Boom[];
  launched: boolean;
};
type Rocket = { x: number; y0: number; y1: number; delay: number; color: string; burst: boolean };
type Boom = { x: number; y: number; born: number; color: string; big: boolean };

const INK = "#3a2418";

const SQ_A = [
  "..........QQQ...............",
  "........QQHHHQQ.............",
  ".......QHHHHHHHQ.....QQ.....",
  "......QHHHOOOOHHQ...QOQQ....",
  ".....QHHOOOOOOOHQ..QOPOQ....",
  ".....QHHOOOOOOOHQ..QOOOOQ...",
  "....QHHOOOOOOOOHQ.QOOOOOOQ..",
  "....QHHOOOOOOOOHQQOOOOOOOOQ.",
  "....QHHOOOOOOOOOQOOOOOOOOOQ.",
  "...QHHOOOOOOOOOOQOOOEWOOOOOQ",
  "...QHHOOOOOOOOOOQOOOOOOOOONQ",
  "...QHHOOOOOOOOOOOQOOOOOOOQQQ",
  "...QHHOOOOOOOOOOOQQOOOOQQAQA",
  "....QHOOOOOOOOOOQ.QOOOOQACAA",
  "....QHOOOOOOOOOOQ..QOQ.QAAAA",
  "....QQOOOOOOOOOOQ..QOQ..QAAQ",
  ".....QOOOOOOOOOOOQQQOQ...QQ.",
  ".....QOOOOOLLLLOOOOQQQ......",
  ".....QOOOOLLLLLLOOOQ........",
  "......QOOOLLLLLLOOOQ........",
  "......QOOOOLLLLOOOOOQ.......",
  ".......QQQ.QQQQ..QQQQ.......",
];
const SQ_B = [
  "..........QQQ...............",
  "........QQHHHQQ.............",
  ".......QHHHHHHHQ.....QQ.....",
  "......QHHHOOOOHHQ...QOQQ....",
  ".....QHHOOOOOOOHQ..QOPOQ....",
  ".....QHHOOOOOOOHQ..QOOOOQ...",
  "....QHHOOOOOOOOHQ.QOOOOOOQ..",
  "....QHHOOOOOOOOHQQOOOOOOOOQ.",
  "....QHHOOOOOOOOOQOOOOOOOOOQ.",
  "...QHHOOOOOOOOOOQOOOEWOOOOOQ",
  "...QHHOOOOOOOOOOQOOOOOOOOONQ",
  "...QHHOOOOOOOOOOOQOOOOOOOQQQ",
  "...QHHOOOOOOOOOOOQQOOOOQQAQA",
  "....QHOOOOOOOOOOQ.QOOOOQACAA",
  "....QHOOOOOOOOOOQ..QOQ.QAAAA",
  "....QQOOOOOOOOOOQ..QOQ..QAAQ",
  ".....QOOOOOOOOOOOQQQOQ...QQ.",
  ".....QOOOOOLLLLOOOOQQQ......",
  ".....QOOOOLLLLLLOOOQ........",
  "......QOOOLLLLLLOOOQ........",
  ".......QOOOOLLLLOOOQ........",
  ".....QQQQ..QQ......QQQQ.....",
];

const TREE = [
  ".......Y.......",
  "......YYY......",
  ".......G.......",
  "......GGG......",
  ".....GGrGG.....",
  "....GGGGGGG....",
  "...GGGbGGyGG...",
  "..GGGGGGGGGGG..",
  ".....GGGGG.....",
  "....GGGrGGG....",
  "...GGyGGGGGbG..",
  "..GGGGGGGGGGGG.",
  ".GGGbGGGrGGGyGG",
  "....GGGGGGG....",
  "...GGGyGGbGG...",
  "..GGGGGGGrGGG..",
  ".GGrGGGGGGGbGG.",
  "GGGGGbGGGyGGGGG",
  "......TTT......",
  "......TTT......",
];

const BELL = [
  "...KKK...",
  "...KYK...",
  "..KYYYK..",
  ".KYYYYYK.",
  ".KYDYYYK.",
  "KYYYYYYYK",
  "KYYYYYYYK",
  "KKKKKKKKK",
  "...KKK...",
];

const SNOWFLAKE = [
  "..K...K..",
  "K.K...K.K",
  ".KKK.KKK.",
  "..KKKKK..",
  "KKKKKKKKK",
  "..KKKKK..",
  ".KKK.KKK.",
  "K.K...K.K",
  "..K...K..",
];

const SLEIGH = [
  "....................................................",
  "....................................................",
  "....................................................",
  "...............KFK..................M.......M.......",
  "..............KFFFK.................MM......MM......",
  ".............KFFFFFK.................M.M...M.M......",
  "............KFFFFFFFK.................M.M.M.M.......",
  "...........KWWWWWWWWWK.................M.M.M........",
  ".............KSSSSK.....................MMM.........",
  ".............KSESEK......................KKK........",
  ".............KSSSSK......................KMMKKK.....",
  "............KWWWWWWK.....................KMMMMMK....",
  "...........KWWWWWWWWK.ggggggggggggggg....KMMMMMnKMK.",
  "....KKKKKKKFRRWWWRRFKKKKKKK........KKKKKKKMMMMMMK...",
  "...KRRrRRRKFRRRRRRRFKRRRRRRK.......KMMMMMMMMMMMMK...",
  "..KRRrRRRRKKRRRRRRRKKRRRRRRRK......KMmMMMMMMMMMMK...",
  ".KRRRRRRRYYYRRRRRRRRRRRRRRRRRK......KMMMMMMMMMMK....",
  "KRRRKRRRRRRRRRRRRRRRRRRRRRRRRK......KMMK..KMMK......",
  "KRRK.KRRRRRRRRRRRRRRRRRRRRRRK.......KMK....KMK......",
  ".KK...KKKKKKKKKKKKKKKKKKKKKK........KK......KK......",
  "....KYYYYYYYYYYYYYYYYYYYYYYYYK......................",
  ".....KKKKKKKKKKKKKKKKKKKKKKKK.......................",
];

const SNOWMAN = [
  "......KKKKKK.......",
  ".....K111111K......",
  ".....K111111K......",
  ".....K111111K......",
  ".....K211111K......",
  "...KKKKKKKKKKKK....",
  "....K444444K.......",
  "....K4E44E4K.......",
  "....K44444cccK.....",
  "....K444444K.......",
  "...KKooooooKK......",
  "..KooooooooooK.....",
  ".K.K33333333K......",
  "K..K333E3333K..K...",
  "...K33333333K.K....",
  "....K333333K.K.....",
  "...KKKKKKKKKK......",
  "..K4444444444K.....",
  ".K4444E444444K.....",
  ".K44444444444K.....",
  ".K444E4444444K.....",
  "..K444444444K......",
  "...KKKKKKKKK.......",
];

const SNOWMAN_WAVE = [
  "......KKKKKK.......",
  ".....K111111K......",
  ".....K111111K......",
  ".....K111111K......",
  ".....K211111K......",
  "...KKKKKKKKKKKK....",
  "....K444444K.......",
  "....K4E44E4K.......",
  "....K44444cccK.....",
  "....K444444K.......",
  "...KKooooooKK..K...",
  "..KooooooooooK.K...",
  ".K.K33333333K..K...",
  "K..K333E3333K......",
  "...K33333333K.K....",
  "....K333333K.K.....",
  "...KKKKKKKKKK......",
  "..K4444444444K.....",
  ".K4444E444444K.....",
  ".K44444444444K.....",
  ".K444E4444444K.....",
  "..K444444444K......",
  "...KKKKKKKKK.......",
];

const DIGITS: Record<string, string[]> = {
  "2": [".####.", "##..##", "....##", "...##.", "..##..", ".##...", "######"],
  "0": [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
  "7": ["######", "....##", "...##.", "...##.", "..##..", "..##..", "..##.."],
};

const FW_COLORS = ["#FF5A1F", "#F59E0B", "#10B981", "#38BDF8"];

function palette(dark: boolean): Record<string, string> {
  return {
    K: dark ? "#1d120b" : INK,
    Q: "#4A2511",
    O: "#C86428",
    H: "#E88B44",
    P: "#E8A07A",
    M: "#9a6236",
    m: "#c98a52",
    S: "#f1c9a5",
    w: "#e6e6ea",
    F: "#d7263d",
    R: "#c8202f",
    g: "#5a4030",
    o: "#FF5A1F",
    c: "#f28a2e",
    "1": "#1f1f24",
    "2": "#3a3a44",
    "3": "#cfe3f5",
    "4": "#f4f9fd",
    n: "#ff2a2a",
    W: "#FFFFFF",
    N: "#2A140A",
    B: "#d27a42",
    D: "#9a4f24",
    L: "#f6dfbf",
    E: "#140c07",
    A: "#c08c45",
    C: "#7a5224",
    Y: "#f6c614",
    D2: "#c9960a",
    T: "#8a5530",
    G: dark ? "#3aa85e" : "#2f8f4e",
    r: "#e0413a",
    b: "#3f7fd6",
    y: "#f6c614",
  };
}

type SpriteOpts = { flip?: boolean; alpha?: number; lit?: (i: number) => boolean; snowKey?: string };

function drawSprite(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  x: number,
  y: number,
  px: number,
  pal: Record<string, string>,
  opts: SpriteOpts = {},
) {
  const w = rows[0].length;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opts.alpha ?? 1));
  ctx.translate(Math.round(x), Math.round(y));
  if (opts.flip) {
    ctx.scale(-1, 1);
    ctx.translate(-w * px, 0);
  }
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < w; c++) {
      let ch = rows[r][c];
      if (ch === ".") continue;
      if (ch === "D") ch = "D2";
      let col = pal[ch] || INK;
      if ((ch === "r" || ch === "b" || ch === "y") && opts.lit && !opts.lit(r * w + c)) col = "#1f5f36";
      if (ch === "K" && opts.snowKey) col = opts.snowKey;
      ctx.fillStyle = col;
      ctx.fillRect(c * px, r * px, px, px);
    }
  }
  ctx.restore();
}

function isDark() {
  return document.documentElement.classList.contains("dark");
}

function logoOrigin() {
  const el = document.querySelector("[data-f27-logo]");
  if (!el) return { x: 70, y: 60 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.bottom + 2 };
}

function playJingle() {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    if (ac.state === "suspended") ac.resume().catch(() => {});
    const E5 = 659.25;
    const notes = [E5, E5, E5, 0, E5, E5, E5, 0, E5, 783.99, 523.25, 587.33, E5];
    const step = 0.115;
    const t0 = ac.currentTime + 0.02;
    notes.forEach((f, i) => {
      if (!f) return;
      const t = t0 + i * step;
      const dur = i === notes.length - 1 ? 0.5 : 0.24;
      const partials: [number, number, OscillatorType][] = [
        [1, 0.15, "sine"],
        [2.76, 0.045, "triangle"],
        [5.4, 0.015, "sine"],
      ];
      for (const [mult, vol, type] of partials) {
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.007);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        g.connect(ac.destination);
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.value = f * mult;
        o.connect(g);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
    });
    window.setTimeout(() => ac.close().catch(() => {}), 2400);
  } catch {
    // sound is optional
  }
}

function playPops() {
  try {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = w.AudioContext || w.webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    if (ac.state === "suspended") ac.resume().catch(() => {});
    [0, 0.55, 1.1, 1.6].forEach((dt, i) => {
      const t = ac.currentTime + 0.75 + dt;
      const len = Math.floor(ac.sampleRate * 0.35);
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const ch = buf.getChannelData(0);
      for (let j = 0; j < len; j++) ch[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / len, 2.2);
      const src = ac.createBufferSource();
      src.buffer = buf;
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 900 + i * 150;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      src.connect(f);
      f.connect(g);
      g.connect(ac.destination);
      src.start(t);
    });
    window.setTimeout(() => ac.close().catch(() => {}), 3200);
  } catch {
    // sound is optional
  }
}

export default function FestiveLayer() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let W = 0;
    let H = 0;
    let dpr = 1;
    let flakes: Flake[] = [];
    let active: Surprise | null = null;
    let lastEgg: Egg | null = null;
    let raf = 0;
    let running = false;
    let lastT = performance.now();

    const mkFlake = (anywhere: boolean): Flake => ({
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : -6,
      r: 2.5 + Math.random() * 2,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.5,
      vy: (14 + Math.random() * 22) * 0.6,
      sway: 6 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
      a: 0.55 + Math.random() * 0.45,
    });

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    flakes = Array.from({ length: W < 700 ? 12 : 20 }, () => mkFlake(true));

    const drawFlake = (f: Flake, dark: boolean, alphaMul = 1, lively = false) => {
      const a = f.a * alphaMul;
      if (a <= 0.01) return;
      // delicate 6-point snowflake: three crossing arms, V-barbs on the larger ones
      let alpha: number;
      if (lively) alpha = (dark ? 0.8 : 0.72) * a;
      else if (dark) alpha = 0.18 + 0.16 * a;
      else alpha = 0.24 + 0.16 * a;
      const R = lively ? f.r + 1.2 : f.r;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.strokeStyle = dark || lively ? (dark ? "rgba(255,255,255," + alpha.toFixed(3) + ")" : "rgba(120,145,185," + alpha.toFixed(3) + ")") : "rgba(148,163,184," + alpha.toFixed(3) + ")";
      ctx.lineWidth = 1;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        const ex = Math.cos(ang) * R;
        const ey = Math.sin(ang) * R;
        ctx.moveTo(0, 0);
        ctx.lineTo(ex, ey);
        if (R >= 3.4) {
          const bx = Math.cos(ang) * R * 0.58;
          const by = Math.sin(ang) * R * 0.58;
          const bl = R * 0.36;
          for (const side of [-1, 1]) {
            const ba = ang + side * (Math.PI / 3.2);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    const drawStatic = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const dark = isDark();
      for (const f of flakes) drawFlake(f, dark);
    };

    const startSurprise = (forced?: Egg) => {
      let kind: Egg;
      if (forced && EGGS.includes(forced)) kind = forced;
      else {
        const pool = EGGS.filter((e) => e !== lastEgg);
        kind = pool[Math.floor(Math.random() * pool.length)];
      }
      lastEgg = kind;
      const now = performance.now();
      const origin = logoOrigin();
      const s: Surprise = {
        kind,
        start: now,
        dur:
          kind === "squirrel" ? 5600 : kind === "bells" ? 4600 : kind === "tree" ? 5800 : kind === "flurry" ? 4000 : 5800,
        dir: Math.random() < 0.5 ? 1 : -1,
        paws: [],
        lastPaw: 0,
        bells: [],
        sparks: [],
        origin,
        trail: [],
        rockets: [],
        booms: [],
        launched: false,
      };
      if (kind === "fireworks") {
        const n = 4;
        for (let i = 0; i < n; i++) {
          const fx = [0.22, 0.74, 0.36, 0.64][i];
          const fy = [0.3, 0.26, 0.2, 0.36][i];
          s.rockets.push({
            x: Math.round(W * fx),
            y0: H + 10,
            y1: Math.round(H * fy) + 60,
            delay: i * 520,
            color: FW_COLORS[i % FW_COLORS.length],
            burst: false,
          });
        }
        playPops();
      }
      if (kind === "bells") {
        for (let i = 0; i < 4; i++) {
          s.bells.push({ x: origin.x + (i - 1.5) * 24, y: origin.y, delay: i * 130 });
        }
        playJingle();
      }
      if (kind === "flurry") {
        for (let i = 0; i < 24; i++) {
          const ang = -Math.PI * 0.1 + Math.random() * Math.PI * 1.2;
          const sp = 50 + Math.random() * 170;
          s.sparks.push({
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp * 0.7,
            life: 1500 + Math.random() * 1500,
            kind: i % 3,
          });
        }
      }
      active = s;
      canvas.setAttribute("data-egg", kind);
      ensureRunning();
    };

    const onSurprise = (e: Event) => {
      const d = (e as CustomEvent).detail as { kind?: Egg } | undefined;
      startSurprise(d?.kind);
    };
    window.addEventListener(WINTER_EVENT, onSurprise);

    const drawSquirrel = (s: Surprise, t: number, now: number, dark: boolean) => {
      const runDur = s.dur - 300;
      const p = Math.min(1, t / runDur);
      const px = W < 700 ? 3 : 4;
      const sw = 28 * px;
      const sh = 22 * px;
      const travel = W + sw * 2;
      const baseX = s.dir === 1 ? -sw + travel * p : W + sw - travel * p;
      const hopPhase = t / 150;
      const hop = Math.abs(Math.sin(hopPhase)) * 14;
      const groundY = H - 12;
      const y = groundY - sh - hop;
      const frame = Math.floor(t / 150) % 2 === 0 ? SQ_A : SQ_B;
      const fade = t > s.dur - 400 ? Math.max(0, (s.dur - t) / 400) : 1;
      if (hop < 3 && t - s.lastPaw > 290 && p < 1) {
        s.lastPaw = t;
        s.paws.push({ x: baseX + sw * 0.4, y: groundY - 3, born: now });
      }
      for (const pw of s.paws) {
        const age = (now - pw.born) / 2400;
        if (age >= 1) continue;
        ctx.globalAlpha = (1 - age) * (dark ? 0.5 : 0.55);
        ctx.fillStyle = dark ? "#c9d2e4" : "#7f92b8";
        const X = Math.round(pw.x);
        const Y = Math.round(pw.y);
        ctx.fillRect(X, Y, 3, 3);
        ctx.fillRect(X + 5, Y - 3, 3, 3);
        ctx.fillRect(X + 10, Y, 2, 2);
        ctx.globalAlpha = 1;
      }
      s.paws = s.paws.filter((pw) => now - pw.born < 2400);
      // tiny ground shadow
      ctx.globalAlpha = 0.12 * fade;
      ctx.fillStyle = dark ? "#ffffff" : "#000000";
      ctx.beginPath();
      ctx.ellipse(baseX + sw * 0.5, groundY + 1, sw * 0.32, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      drawSprite(ctx, frame, baseX, y, px, palette(dark), { flip: s.dir === -1, alpha: fade });
    };

    const drawBells = (s: Surprise, t: number, dark: boolean) => {
      const px = 3;
      for (const b of s.bells) {
        const lt = t - b.delay;
        if (lt < 0) continue;
        const fall = Math.min(1, lt / 650);
        const ease = 1 - Math.pow(1 - fall, 3);
        const bounce = lt > 650 ? Math.abs(Math.sin((lt - 650) / 170)) * Math.max(0, 9 - (lt - 650) / 140) : 0;
        const y = b.y + 6 + ease * 40 - bounce;
        const swing = lt > 650 ? Math.sin((lt - 650) / 130) * 0.3 * Math.max(0, 1 - (lt - 650) / 2500) : 0;
        const fadeIn = Math.min(1, lt / 180);
        const fadeOut = t > s.dur - 700 ? Math.max(0, (s.dur - t) / 700) : 1;
        ctx.save();
        ctx.translate(Math.round(b.x), Math.round(y));
        ctx.rotate(swing);
        drawSprite(ctx, BELL, -4.5 * px, 0, px, palette(dark), { alpha: fadeIn * fadeOut });
        ctx.restore();
      }
    };

    const drawTree = (s: Surprise, t: number, dark: boolean) => {
      const px = W < 700 || H < 520 ? 4 : 6;
      const tw = 15 * px;
      const th = 20 * px;
      const x = 20;
      const groundY = H - 16;
      const grow = Math.min(1, t / 1400);
      const eased = 1 - Math.pow(1 - grow, 3);
      const fadeOut = t > s.dur - 900 ? Math.max(0, (s.dur - t) / 900) : 1;
      const top = groundY - th;
      if (grow >= 1) {
        const glow = 0.2 + 0.08 * Math.sin(t / 320);
        const cx = x + tw / 2;
        const cy = top + th * 0.5;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, th * 0.85);
        g.addColorStop(0, "rgba(246,198,20," + (glow * fadeOut).toFixed(3) + ")");
        g.addColorStop(1, "rgba(246,198,20,0)");
        ctx.fillStyle = g;
        ctx.fillRect(cx - th, cy - th, th * 2, th * 2);
      }
      const shownH = th * eased;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 2, groundY - shownH, tw + 4, shownH + 2);
      ctx.clip();
      drawSprite(ctx, TREE, x, top, px, palette(dark), {
        alpha: fadeOut,
        lit: (i) => grow >= 1 && Math.sin(t / 170 + i * 1.7) > -0.25,
      });
      ctx.restore();
      // little snow mound at the base
      if (eased > 0.3) {
        ctx.globalAlpha = 0.8 * fadeOut;
        ctx.fillStyle = dark ? "rgba(230,236,248,0.85)" : "rgba(255,255,255,0.95)";
        ctx.beginPath();
        ctx.ellipse(x + tw / 2, groundY + 1, tw * 0.42 * eased, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    const drawFlurry = (s: Surprise, t: number, dark: boolean) => {
      const env = t < 600 ? t / 600 : t > s.dur - 900 ? Math.max(0, (s.dur - t) / 900) : 1;
      const n = 64;
      for (let i = 0; i < n; i++) {
        const seed = i * 97.13;
        const speed = 90 + (i % 7) * 22;
        const yy = ((seed * 3.1 + (t / 1000) * speed) % (H + 20)) - 10;
        const xx = (seed * 7.7) % W + Math.sin(t / 420 + i) * (18 + (i % 5) * 6) + (t / 1000) * 24 * ((i % 3) - 1);
        const x = (((xx % (W + 20)) + W + 20) % (W + 20)) - 10;
        drawFlake({ x, y: yy, r: 2.6 + (i % 4) * 0.7, vy: 0, sway: 0, phase: 0, a: 0.95, rot: i * 0.7 + t / 900, spin: 0 }, dark, env, true);
      }
      const ts = t / 1000;
      for (const sp of s.sparks) {
        const age = (t / sp.life);
        if (age >= 1) continue;
        const x = s.origin.x + sp.vx * ts + Math.sin(t / 300 + sp.vx) * 8;
        const y = s.origin.y + 10 + sp.vy * ts + 60 * ts * ts;
        const a = (1 - age) * env;
        if (sp.kind === 0) {
          drawSprite(ctx, SNOWFLAKE, x - 9, y - 9, 2, palette(dark), {
            alpha: a,
            snowKey: dark ? "#ffffff" : "#7d97c4",
          });
        } else {
          ctx.fillStyle = dark ? "rgba(255,255,255," + a.toFixed(3) + ")" : "rgba(110,140,195," + (a * 0.9).toFixed(3) + ")";
          const sz = sp.kind === 1 ? 3 : 2;
          ctx.fillRect(Math.round(x - sz), Math.round(y), sz * 2 + 1, 1);
          ctx.fillRect(Math.round(x), Math.round(y - sz), 1, sz * 2 + 1);
        }
      }
      drawSprite(ctx, SNOWFLAKE, s.origin.x - 13.5, s.origin.y + 8, 3, palette(dark), {
        alpha: env,
        snowKey: dark ? "#ffffff" : "#6f8ab8",
      });
    };

    const drawSleigh = (s: Surprise, t: number, now: number, dark: boolean) => {
      const px = W < 700 ? 2 : 3;
      const cols = SLEIGH[0].length;
      const rows = SLEIGH.length;
      const sw = cols * px;
      const sh = rows * px;
      const p = Math.min(1, t / (s.dur - 200));
      const travel = W + sw * 2;
      const x = -sw + travel * p;
      const y = 34 + Math.sin(t / 380) * 6;
      const fade = t > s.dur - 500 ? Math.max(0, (s.dur - t) / 500) : 1;
      if (p < 1 && (s.trail.length === 0 || now - s.trail[s.trail.length - 1].born > 70)) {
        s.trail.push({ x: x + 2, y: y + sh * 0.72 + (Math.random() - 0.5) * 10, born: now, k: Math.floor(Math.random() * 3) });
      }
      for (const sp of s.trail) {
        const age = (now - sp.born) / 1800;
        if (age >= 1) continue;
        const tw = 0.6 + 0.4 * Math.sin(now / 90 + sp.x);
        ctx.globalAlpha = (1 - age) * 0.9 * tw * fade;
        ctx.fillStyle = sp.k === 0 ? "#F6C614" : sp.k === 1 ? "#FFD966" : "#FF5A1F";
        const X = Math.round(sp.x - age * 14);
        const Y = Math.round(sp.y + age * 10);
        const sz = sp.k === 2 ? 2 : 3;
        ctx.fillRect(X, Y, sz, sz);
        if (sp.k === 0) {
          ctx.fillRect(X - 2, Y + 1, 2, 1);
          ctx.fillRect(X + sz, Y + 1, 2, 1);
          ctx.fillRect(X + 1, Y - 2, 1, 2);
          ctx.fillRect(X + 1, Y + sz, 1, 2);
        }
      }
      ctx.globalAlpha = 1;
      s.trail = s.trail.filter((sp) => now - sp.born < 1800);
      // red nose glow
      const noseX = x + 49 * px;
      const noseY = y + 12 * px;
      const glow = ctx.createRadialGradient(noseX, noseY, 1, noseX, noseY, 14);
      glow.addColorStop(0, "rgba(255,60,40," + (0.55 * fade).toFixed(3) + ")");
      glow.addColorStop(1, "rgba(255,60,40,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(noseX - 14, noseY - 14, 28, 28);
      drawSprite(ctx, SLEIGH, x, y, px, palette(dark), { alpha: fade });
    };

    const drawSnowman = (s: Surprise, t: number, dark: boolean) => {
      const px = W < 700 || H < 520 ? 3 : 4;
      const cols = SNOWMAN[0].length;
      const rows = SNOWMAN.length;
      const sw = cols * px;
      const sh = rows * px;
      // sit left of the bottom-right zoom pill
      const pill = document.querySelector('[data-board-control="true"]');
      const pillLeft = pill ? pill.getBoundingClientRect().left : W - 170;
      let x = Math.round(pillLeft - sw - 28);
      if (x < 8) x = Math.max(8, W - sw - 8);
      const groundY = H - 18;
      const top = groundY - sh;
      const fadeOut = t > s.dur - 600 ? Math.max(0, (s.dur - t) / 600) : 1;
      const meltStart = 4000;
      const melt = t > meltStart ? Math.min(1, (t - meltStart) / 1200) : 0;
      const stage = (a: number) => (t < a ? 0 : Math.min(1, (t - a) / 380));
      const s1 = stage(0);
      const s2 = stage(650);
      const s3 = stage(1300);
      const wave = t > 1900 && t < meltStart ? Math.sin((t - 1900) / 150) > 0 : false;
      const sprite = wave ? SNOWMAN_WAVE : SNOWMAN;
      const pal = palette(dark);
      const drawPart = (r0: number, r1: number, prog: number) => {
        if (prog <= 0) return;
        const ease = 1 - Math.pow(1 - prog, 3);
        const partTop = top + r0 * px;
        const partBot = top + (r1 + 1) * px;
        const drop = (1 - ease) * -26;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 4 * px, partTop - 2, sw + 8 * px, partBot - partTop + 4);
        ctx.clip();
        ctx.globalAlpha = Math.min(1, prog * 1.6) * fadeOut;
        drawSprite(ctx, sprite, x, top + drop, px, pal, { alpha: 1 });
        ctx.restore();
        ctx.globalAlpha = 1;
      };
      if (melt <= 0) {
        // rows: bottom ball 17-22, middle 10-16, head+hat 0-9
        drawPart(17, 22, s1);
        drawPart(10, 16, s2);
        drawPart(0, 9, s3);
      } else {
        // melt: squash down toward the ground and spread into a puddle
        const squash = 1 - melt * 0.92;
        ctx.save();
        ctx.globalAlpha = fadeOut * (1 - melt * 0.3);
        ctx.translate(0, groundY);
        ctx.scale(1 + melt * 0.5, squash);
        ctx.translate(0, -groundY);
        drawSprite(ctx, SNOWMAN, x, top, px, pal, { alpha: 1 });
        ctx.restore();
        ctx.globalAlpha = Math.min(1, melt * 1.4) * fadeOut * 0.9;
        ctx.fillStyle = dark ? "#b9cbe3" : "#d6e4f5";
        ctx.beginPath();
        ctx.ellipse(x + sw / 2, groundY + 1, sw * (0.35 + melt * 0.45), 3 + melt * 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    const drawFireworks = (s: Surprise, t: number, now: number, dark: boolean) => {
      const fadeOut = t > s.dur - 800 ? Math.max(0, (s.dur - t) / 800) : 1;
      const P = 3;
      for (const rk of s.rockets) {
        const lt = t - rk.delay;
        if (lt < 0) continue;
        const flight = 750;
        if (lt < flight) {
          const q = lt / flight;
          const ease = 1 - Math.pow(1 - q, 2);
          const y = rk.y0 + (rk.y1 - rk.y0) * ease;
          ctx.globalAlpha = fadeOut;
          ctx.fillStyle = rk.color;
          ctx.fillRect(rk.x, Math.round(y), P, P * 2);
          ctx.fillStyle = dark ? "rgba(255,255,255,0.6)" : "rgba(120,130,150,0.5)";
          for (let k = 1; k <= 4; k++) ctx.fillRect(rk.x + 1, Math.round(y) + P * 2 + k * 5, 1, 3);
          ctx.globalAlpha = 1;
        } else if (!rk.burst) {
          rk.burst = true;
          s.booms.push({ x: rk.x, y: rk.y1, born: now, color: rk.color, big: false });
        }
      }
      // 2027 burst in the middle after the rockets
      if (t > 2700 && !s.launched) {
        s.launched = true;
        s.booms.push({ x: Math.round(W / 2), y: Math.round(H * 0.3) + 40, born: now, color: "#FF5A1F", big: true });
      }
      for (const bm of s.booms) {
        const age = (now - bm.born) / (bm.big ? 2400 : 1700);
        if (age >= 1) continue;
        const ease = 1 - Math.pow(1 - Math.min(1, age * 1.6), 3);
        const radius = (bm.big ? 120 : 78) * ease;
        const a = (age < 0.7 ? 1 : (1 - age) / 0.3) * fadeOut;
        const n = bm.big ? 28 : 20;
        ctx.globalAlpha = a;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2 + (bm.big ? 0.1 : 0);
          const rr = radius * (k % 2 === 0 ? 1 : 0.72);
          const x = bm.x + Math.cos(ang) * rr;
          const y = bm.y + Math.sin(ang) * rr + age * age * 40;
          const col = bm.big ? FW_COLORS[k % FW_COLORS.length] : k % 3 === 0 ? "#F59E0B" : bm.color;
          ctx.fillStyle = col;
          const sz = k % 2 === 0 ? P : 2;
          ctx.fillRect(Math.round(x), Math.round(y), sz, sz);
          // short pixel trail toward the center
          if (age < 0.5) {
            ctx.globalAlpha = a * 0.5;
            ctx.fillRect(Math.round(bm.x + Math.cos(ang) * rr * 0.8), Math.round(bm.y + Math.sin(ang) * rr * 0.8), 2, 2);
            ctx.globalAlpha = a;
          }
        }
        // flash at center
        if (age < 0.15) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(bm.x - 3, bm.y - 3, 6, 6);
        }
        ctx.globalAlpha = 1;
        if (bm.big) {
          const text = "2027";
          const dpx = W < 700 ? 4 : 6;
          const dw = 6 * dpx;
          const gap = 2 * dpx;
          const total = text.length * dw + (text.length - 1) * gap;
          const appear = Math.min(1, age * 4);
          const scale = 0.6 + 0.4 * appear + (age > 0.1 && age < 0.25 ? 0.08 : 0);
          const ta = (age < 0.75 ? 1 : (1 - age) / 0.25) * fadeOut;
          ctx.save();
          ctx.translate(bm.x, bm.y + 6);
          ctx.scale(scale, scale);
          let dx = -total / 2;
          for (const ch of text) {
            const rows = DIGITS[ch];
            for (let rr = 0; rr < rows.length; rr++) {
              for (let cc = 0; cc < rows[rr].length; cc++) {
                if (rows[rr][cc] !== "#") continue;
                ctx.globalAlpha = ta;
                ctx.fillStyle = dark ? "#2a1508" : "#ffffff";
                ctx.fillRect(Math.round(dx + cc * dpx) + 2, rr * dpx + 2, dpx, dpx);
                ctx.fillStyle = "#FF5A1F";
                ctx.fillRect(Math.round(dx + cc * dpx), rr * dpx, dpx, dpx);
              }
            }
            dx += dw + gap;
          }
          ctx.restore();
          ctx.globalAlpha = 1;
        }
      }
      s.booms = s.booms.filter((bm) => now - bm.born < 2500);
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const dark = isDark();
      const boost = active?.kind === "flurry" ? 1.6 : 1;
      for (const f of flakes) {
        f.y += f.vy * dt * boost;
        f.phase += dt * 0.9;
        f.rot += f.spin * dt;
        f.x += Math.sin(f.phase) * f.sway * dt;
        if (f.y > H + 6) Object.assign(f, mkFlake(false));
        if (f.x < -6) f.x = W + 6;
        if (f.x > W + 6) f.x = -6;
        drawFlake(f, dark);
      }
      if (active) {
        const t = now - active.start;
        if (t >= active.dur) {
          active = null;
          canvas.removeAttribute("data-egg");
        } else if (active.kind === "squirrel") drawSquirrel(active, t, now, dark);
        else if (active.kind === "bells") drawBells(active, t, dark);
        else if (active.kind === "tree") drawTree(active, t, dark);
        else if (active.kind === "sleigh") drawSleigh(active, t, now, dark);
        else if (active.kind === "snowman") drawSnowman(active, t, dark);
        else if (active.kind === "fireworks") drawFireworks(active, t, now, dark);
        else drawFlurry(active, t, dark);
      }
      if (running) raf = requestAnimationFrame(frame);
    };

    function ensureRunning() {
      if (running || document.hidden) return;
      if (reduce.matches && !active) {
        drawStatic();
        return;
      }
      running = true;
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }

    const ro = new ResizeObserver(() => {
      resize();
      if (!running) drawStatic();
    });
    ro.observe(canvas);

    const onVis = () => {
      if (document.hidden) {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else ensureRunning();
    };
    document.addEventListener("visibilitychange", onVis);

    const onReduce = () => {
      if (reduce.matches && !active) {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        drawStatic();
      } else ensureRunning();
    };
    reduce.addEventListener("change", onReduce);

    const mo = new MutationObserver(() => {
      if (!running) drawStatic();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    if (reduce.matches) drawStatic();
    else ensureRunning();

    return () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener(WINTER_EVENT, onSurprise);
      document.removeEventListener("visibilitychange", onVis);
      reduce.removeEventListener("change", onReduce);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-festive-layer="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 15,
      }}
    />
  );
}
