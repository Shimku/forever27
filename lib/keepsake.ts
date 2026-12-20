import { aestheticById } from "./aesthetics";
import { coordLabel } from "./types";

export function formatStampDate(ts: number) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  }).format(new Date(ts));
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

export function downloadKeepsakePng(tile: {
  id: string;
  title: string;
  prompt: string;
  x: number;
  y: number;
  w: number;
  h: number;
  aesthetic: string;
  authorName?: string | null;
  dedication?: string | null;
  createdAt: number;
}) {
  const aesthetic = aestheticById(tile.aesthetic);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background
  ctx.fillStyle = "#0b0b0d";
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle dot grid
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (let gx = 40; gx <= 1160; gx += 32) {
    for (let gy = 40; gy <= 590; gy += 32) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer card frame
  ctx.fillStyle = "#141418";
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(48, 48, 1104, 534, 20);
  ctx.fill();
  ctx.stroke();

  // Accent bar
  ctx.fillStyle = aesthetic.accent;
  ctx.beginPath();
  ctx.roundRect(48, 48, 10, 534, [20, 0, 0, 20]);
  ctx.fill();

  // Top metadata row
  ctx.fillStyle = "#a1a1aa";
  ctx.font = "600 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("FOREVER27  /  PERMANENT 2027 WALL", 96, 110);

  const coord = `${coordLabel(tile.x, tile.y)}  ${tile.w}x${tile.h}`;
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  const coordW = ctx.measureText(coord).width;
  ctx.fillText(coord, 1104 - coordW, 110);

  // Aesthetic pill
  ctx.fillStyle = aesthetic.accent;
  ctx.beginPath();
  ctx.arc(106, 168, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e4e4e7";
  ctx.font = "600 18px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(aesthetic.name.toUpperCase(), 124, 174);

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 58px -apple-system, BlinkMacSystemFont, sans-serif";
  const titleLines = wrapText(ctx, tile.title, 980, 2);
  let y = 262;
  for (const line of titleLines) {
    ctx.fillText(line, 96, y);
    y += 68;
  }

  // Dedication or prompt
  const subtext = tile.dedication ? `"${tile.dedication}"` : tile.prompt;
  ctx.fillStyle = "#a1a1aa";
  ctx.font = tile.dedication
    ? "italic 28px Georgia, serif"
    : "400 25px -apple-system, BlinkMacSystemFont, sans-serif";
  const subLines = wrapText(ctx, subtext, 980, 2);
  y += 16;
  for (const line of subLines) {
    ctx.fillText(line, 96, y);
    y += 38;
  }

  // Footer divider
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(96, 488);
  ctx.lineTo(1104, 488);
  ctx.stroke();

  // Creator stamp & link
  const dateStr = formatStampDate(tile.createdAt);
  const stamp = tile.authorName ? `Left by ${tile.authorName} on ${dateStr}` : `Left on ${dateStr}`;
  ctx.fillStyle = "#e4e4e7";
  ctx.font = "500 22px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(stamp, 96, 536);

  const linkText = `forever27.vercel.app/t/${tile.id}`;
  ctx.fillStyle = "#a1a1aa";
  ctx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  const linkW = ctx.measureText(linkText).width;
  ctx.fillText(linkText, 1104 - linkW, 536);

  const a = document.createElement("a");
  a.download = `forever27-${coordLabel(tile.x, tile.y).toLowerCase()}-${tile.id}.png`;
  a.href = canvas.toDataURL("image/png");
  a.click();
}
