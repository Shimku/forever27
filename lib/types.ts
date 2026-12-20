export type TileStatus = "verified" | "unverified_local" | "hidden" | "pending";
export type TileKind = "seed" | "visitor" | "admin";
export type VerifyEngine = "luxor" | "local_preflight";

export type ViewerState = {
  claimsUsed: number;
  claimsMax: number;
  claimsLeft: number;
  triesUsed: number;
  triesMax: number;
  triesLeft: number;
  freeMaxCells?: number;
  stripeEnabled?: boolean;
};

export type PreviewDraft = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  prompt: string;
  aesthetic: string | null;
  handle: string | null;
  dedication: string | null;
  html: string;
  verification: VerificationSummary | null;
  createdAt: string;
};

export type VerificationSummary = {
  engine: VerifyEngine;
  sandboxId: string | null;
  snapshotId: string | null;
  bootMs: number;
  runMs: number;
  passed: boolean;
};

export type GridTile = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  aesthetic: string;
  status: TileStatus;
  kind: TileKind;
  upvotes: number;
  views: number;
  demo: boolean;
  createdAt: number;
  authorName: string | null;
  dedication: string | null;
  engine: VerifyEngine | null;
  totalMs: number | null;
  verification?: VerificationSummary | null;
};

export type TileNote = {
  id: string;
  tileId: string;
  author: string;
  body: string;
  createdAt: number;
};

export type CheckMap = {
  loaded: boolean;
  noConsoleErrors: boolean;
  noPageErrors: boolean;
  nonBlank: boolean;
  noOverflow: boolean;
  noNetwork: boolean;
  interactive: boolean;
};

export type SizeChecks = {
  grid: CheckMap;
  modal: CheckMap;
};

export type VerificationRow = {
  id: string;
  tileId: string;
  attempt: number;
  engine: VerifyEngine;
  sandboxId: string | null;
  snapshotId: string | null;
  bootMs: number;
  runMs: number;
  totalMs: number;
  checks: SizeChecks | Record<string, unknown>;
  log: string;
  passed: boolean;
  createdAt: number;
};

export type TileDetail = GridTile & {
  prompt: string;
  html: string;
  previewPng: string | null;
  verifications: VerificationRow[];
  notes: TileNote[];
};

export const GRID_COLS = 52;
export const GRID_ROWS = 39;
export const TOTAL_PLAYABLE_CELLS = 2027;
export const CELL = 64;
export const GAP = 8;
export const STEP = CELL + GAP;
export const CELL_MOBILE = 44;
export const GAP_MOBILE = 6;
export const MAX_PLOT = 5;
export const HOLD_MS = 10 * 60 * 1000;

export function tilePixels(w: number, h: number, cell = CELL, gap = GAP) {
  return {
    width: w * cell + (w - 1) * gap,
    height: h * cell + (h - 1) * gap,
  };
}

export function modalPixels(w: number, h: number, max = 560) {
  const grid = tilePixels(w, h);
  const scale = Math.min(max / grid.width, max / grid.height, 3);
  return {
    width: Math.round(grid.width * scale),
    height: Math.round(grid.height * scale),
  };
}

export function colLabel(x: number) {
  if (x < 26) return String.fromCharCode(65 + x);
  const first = Math.floor(x / 26) - 1;
  const second = x % 26;
  return String.fromCharCode(65 + first) + String.fromCharCode(65 + second);
}

export function coordLabel(x: number, y: number) {
  return `${colLabel(x)}${y + 1}`;
}

export function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function aspectLabel(w: number, h: number) {
  const g = gcd(w, h);
  return `${w / g}:${h / g}`;
}

export function plotLabel(x: number, y: number, w: number, h: number) {
  return `${coordLabel(x, y)}  ${w}x${h}  ${aspectLabel(w, h)}`;
}
