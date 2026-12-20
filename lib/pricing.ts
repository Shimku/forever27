// Pricing and free-tier rules for Forever27 checkout.
// FREE_MAX_CELLS defaults to 4 (1x1, 2x1, 1x2, 2x2 are free for the first plot).
// Set FREE_MAX_CELLS=1 after the demo window to make only 1x1 free.

export const BASE_PREVIEW_TRIES = 3;
export const BASE_PERMANENT_PLOTS = 1;

export const TRIES_PACK_TRIES = 5;
export const TRIES_PACK_CENTS = 300;

export const EXTRA_PLOT_TRIES = 3;
export const EXTRA_PLOT_CENTS = 500;

export const BIG_PLOT_CENTS_PER_CELL = 100;

export type CheckoutKind = "tries_5" | "extra_plot" | "big_plot";

export function freeMaxCells(): number {
  const raw = Number(process.env.FREE_MAX_CELLS || 4);
  if (!Number.isFinite(raw) || raw < 1) return 4;
  return Math.floor(raw);
}

export function stripeEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function bigPlotCents(w: number, h: number): number {
  return Math.max(1, w * h) * BIG_PLOT_CENTS_PER_CELL;
}

export function bigPlotMessage(cells: number): string {
  return "Plots larger than 2x2 cost $1 per cell, $" + cells + " for this one.";
}
