import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import { aestheticById, type AestheticId } from "../lib/aesthetics";
import { generateHtml, repairHtml } from "../lib/generate/llm";
import { scanHtml } from "../lib/scan";
import { SEEDS } from "../lib/seeds";
import { modalPixels, tilePixels } from "../lib/types";

type Category = "functional" | "creative" | "rubbish" | "personal";

type Spec = {
  id: string;
  title: string;
  aesthetic: AestheticId;
  w: number;
  h: number;
  category: Category;
  prompt: string;
};

const SPECS: Spec[] = [
  // Functional / Interactive Tools & Toys (8)
  { id: "lab-01", title: "2027 Breathing Orb", aesthetic: "a1", w: 2, h: 2, category: "functional", prompt: "Interactive 2027 breathing timer with refractive glass orb" },
  { id: "lab-02", title: "Braun Pocket Beats", aesthetic: "a2", w: 3, h: 2, category: "functional", prompt: "Braun-style pocket drum beat sequencer with 4 pads and tempo slider" },
  { id: "lab-03", title: "Bug Blaster 2026", aesthetic: "a3", w: 3, h: 3, category: "functional", prompt: "Playable retro pixel space shooter where you blast 2026 bugs" },
  { id: "lab-04", title: "Voxel Cube Stacker", aesthetic: "a4", w: 3, h: 2, category: "functional", prompt: "Isometric 3D voxel block stacker where clicking drops colored cubes" },
  { id: "lab-05", title: "Rotary Pitch Tuner", aesthetic: "a5", w: 2, h: 2, category: "functional", prompt: "Tactile rotary guitar tuner and synth pitch knob with real LED meter" },
  { id: "lab-06", title: "World Clock Live", aesthetic: "a6", w: 3, h: 2, category: "functional", prompt: "Live-flipping 2027 London, Tokyo, and NYC world clock tile" },
  { id: "lab-07", title: "NDOT Pomodoro", aesthetic: "a7", w: 2, h: 2, category: "functional", prompt: "Dot-matrix Pomodoro focus timer with tap to start and reset" },
  { id: "lab-08", title: "Riso Stamp Studio", aesthetic: "a8", w: 3, h: 2, category: "functional", prompt: "Interactive risograph poster stamp studio where you layer 3 ink colors" },

  // Creative / Playable / Wild Prompts (6)
  { id: "lab-09", title: "Prism Water Drops", aesthetic: "a1", w: 3, h: 2, category: "creative", prompt: "Gravity water-drop physics toy inside a glass prism" },
  { id: "lab-10", title: "Pixel Cat Pet", aesthetic: "a3", w: 2, h: 2, category: "creative", prompt: "Tiny tamagotchi pixel cat you can feed and pet" },
  { id: "lab-11", title: "Voxel Campfire", aesthetic: "a4", w: 2, h: 2, category: "creative", prompt: "Spinning isometric voxel campfire that crackles when tapped" },
  { id: "lab-12", title: "Brass Habit Flipper", aesthetic: "a5", w: 3, h: 1, category: "creative", prompt: "Mechanical click-clack habit streak flipper with brass switches" },
  { id: "lab-13", title: "Mood Mosaic Tile", aesthetic: "a6", w: 2, h: 2, category: "creative", prompt: "Live mood mosaic tile that shuffles bold color affirmations" },
  { id: "lab-14", title: "2027 Tarot Puller", aesthetic: "a8", w: 2, h: 2, category: "creative", prompt: "Fortune cookie and tarot card puller with 2027 predictions" },

  // Rubbish / Vague / 1-Word / Chaotic Prompts (5)
  { id: "lab-15", title: "Beans Toy", aesthetic: "a3", w: 2, h: 1, category: "rubbish", prompt: "beans" },
  { id: "lab-16", title: "ASDF Prism", aesthetic: "a1", w: 1, h: 1, category: "rubbish", prompt: "asdf" },
  { id: "lab-17", title: "Voxel Banana", aesthetic: "a4", w: 2, h: 2, category: "rubbish", prompt: "banana???" },
  { id: "lab-18", title: "Surprise Matrix", aesthetic: "a7", w: 2, h: 1, category: "rubbish", prompt: "idk surprise me" },
  { id: "lab-19", title: "Mystery Switch", aesthetic: "a5", w: 1, h: 1, category: "rubbish", prompt: "make something" },

  // Personal / Commemorative Prompts (5)
  { id: "lab-20", title: "Candle for Grandad", aesthetic: "a8", w: 3, h: 2, category: "personal", prompt: "A quiet glowing candle to remember my grandad in 2027" },
  { id: "lab-21", title: "London 2027 Bucket", aesthetic: "a1", w: 3, h: 2, category: "personal", prompt: "London 2027 bucket list spinner for me and Olivia" },
  { id: "lab-22", title: "Mom 60th Confetti", aesthetic: "a2", w: 2, h: 2, category: "personal", prompt: "For my mom's 60th birthday in 2027, tap to release confetti" },
  { id: "lab-23", title: "Shoreditch Ramen", aesthetic: "a6", w: 2, h: 2, category: "personal", prompt: "Our midnight ramen nights in Shoreditch, stamp a bowl counter" },
  { id: "lab-24", title: "2027 Ship Oath", aesthetic: "a7", w: 3, h: 2, category: "personal", prompt: "2027 resolution oath card: ship every week, hold button to sign" },
];

type CheckResult = {
  noConsoleErrors: boolean;
  noPageErrors: boolean;
  nonBlank: boolean;
  noOverflow: boolean;
  noForbiddenChars: boolean;
  interactive: boolean;
};

function findChrome(): string {
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    path.join(process.env.HOME || "/home/box", ".cache/ms-playwright/chromium-1259/chrome-linux/chrome"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return "/usr/bin/google-chrome";
}

function packBoard(items: { id: string; w: number; h: number }[], maxCols = 22) {
  const occupied = new Set<string>();
  const placed = new Map<string, { x: number; y: number }>();

  const fits = (x: number, y: number, w: number, h: number) => {
    if (x + w > maxCols) return false;
    for (let dx = 0; dx < w; dx++) {
      for (let dy = 0; dy < h; dy++) {
        if (occupied.has(`${x + dx},${y + dy}`)) return false;
      }
    }
    return true;
  };

  for (const it of items) {
    let found = false;
    for (let y = 0; y < 40 && !found; y++) {
      for (let x = 0; x < maxCols && !found; x++) {
        if (fits(x, y, it.w, it.h)) {
          for (let dx = 0; dx < it.w; dx++) {
            for (let dy = 0; dy < it.h; dy++) {
              occupied.add(`${x + dx},${y + dy}`);
            }
          }
          placed.set(it.id, { x, y });
          found = true;
        }
      }
    }
  }
  return placed;
}

async function verifyAtSize(
  browser: Browser,
  html: string,
  width: number,
  height: number,
  shotPath?: string,
): Promise<{ checks: CheckResult; diagnostics: string[] }> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err.message || err));
  });

  await page.setContent(html, { waitUntil: "load", timeout: 10000 });
  await page.waitForTimeout(350);

  const before = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rootOverflow =
      document.documentElement.scrollWidth > vw + 2 ||
      document.documentElement.scrollHeight > vh + 2 ||
      document.body.scrollWidth > vw + 2 ||
      document.body.scrollHeight > vh + 2;

    const clippedEls: string[] = [];
    const all = Array.from(document.querySelectorAll("button, a, span, div, p, h1, h2, h3, canvas, svg"));
    let painted = 0;
    for (const el of all) {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 2 && r.height >= 2) painted++;
      if (el.tagName === "BUTTON" || (el.children.length === 0 && (el.textContent || "").trim().length > 0)) {
        if (r.right > vw + 3 || r.bottom > vh + 3 || r.left < -3 || r.top < -3) {
          clippedEls.push(`${el.tagName}(${(el.textContent || "").trim().slice(0, 16)}): r=${Math.round(r.right)}/${vw} b=${Math.round(r.bottom)}/${vh}`);
        }
      }
    }

    const text = document.body.innerText || "";
    const hasForbidden = text.includes("\u00b7") || text.includes("\u2014");
    const hasCanvas = document.querySelectorAll("canvas").length > 0;
    const hasSvg = document.querySelectorAll("svg").length > 0;

    return {
      rootOverflow,
      clippedEls: clippedEls.slice(0, 5),
      nonBlank: text.trim().length > 0 || painted >= 2 || hasCanvas || hasSvg,
      hasForbidden,
      htmlSnap: document.body.innerHTML,
    };
  });

  const shot1 = await page.screenshot({ type: "png" });

  // Interact: click first interactive element or center
  const target = await page.$("button, [role=button], input, canvas, svg");
  if (target) {
    try {
      await target.click({ timeout: 1500 });
    } catch {
      await page.mouse.click(width / 2, height / 2);
    }
  } else {
    await page.mouse.click(width / 2, height / 2);
  }
  await page.waitForTimeout(400);

  const afterHtml = await page.evaluate(() => document.body.innerHTML);
  const shot2 = await page.screenshot({ type: "png" });

  if (shotPath) {
    writeFileSync(shotPath, shot2);
  }

  await context.close();

  const changed = afterHtml !== before.htmlSnap || Buffer.compare(shot1, shot2) !== 0;
  const noOverflow = !before.rootOverflow && before.clippedEls.length === 0;
  const diagnostics: string[] = [];
  if (consoleErrors.length) diagnostics.push(`Console errors: ${consoleErrors.join("; ")}`);
  if (pageErrors.length) diagnostics.push(`Page errors: ${pageErrors.join("; ")}`);
  if (!before.nonBlank) diagnostics.push("Rendered blank");
  if (!noOverflow) {
    diagnostics.push(
      `Overflow/clipping at ${width}x${height}: rootOverflow=${before.rootOverflow}, clipped=[${before.clippedEls.join(", ")}]`,
    );
  }
  if (before.hasForbidden) diagnostics.push("Forbidden middot or em dash found in rendered text");
  if (!changed) diagnostics.push(`No visible DOM or pixel change after click at ${width}x${height}`);

  return {
    checks: {
      noConsoleErrors: consoleErrors.length === 0,
      noPageErrors: pageErrors.length === 0,
      nonBlank: before.nonBlank,
      noOverflow,
      noForbiddenChars: !before.hasForbidden,
      interactive: changed,
    },
    diagnostics,
  };
}

async function verifyBoth(browser: Browser, html: string, w: number, h: number, thumbPath?: string) {
  const gridPx = tilePixels(w, h);
  const modalPx = modalPixels(w, h, 480);
  const gridRes = await verifyAtSize(browser, html, gridPx.width, gridPx.height);
  const modalRes = await verifyAtSize(browser, html, modalPx.width, modalPx.height, thumbPath);
  const passed =
    Object.values(gridRes.checks).every(Boolean) &&
    Object.values(modalRes.checks).every(Boolean);
  return {
    passed,
    checks: { grid: gridRes.checks, modal: modalRes.checks },
    diagnostics: [...gridRes.diagnostics, ...modalRes.diagnostics],
  };
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is required.");
    process.exit(1);
  }

  const shotsDir = "/workspace/forever27-shots";
  const tilesDir = path.join(shotsDir, "lab-tiles");
  mkdirSync(tilesDir, { recursive: true });
  mkdirSync(path.join(process.cwd(), "data"), { recursive: true });

  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  // Step 1: Verify all 8 starter seeds first!
  console.log("=== Verifying 8 rewritten starter seeds ===");
  let seedsPassed = 0;
  for (const seed of SEEDS) {
    const scanned = scanHtml(seed.html);
    const v = await verifyBoth(browser, scanned.html, seed.w, seed.h);
    if (v.passed) seedsPassed++;
    console.log(`  ${seed.id} (${seed.title}, ${seed.w}x${seed.h}): ${v.passed ? "PASS" : "FAIL"} ${v.diagnostics.join(" | ")}`);
  }
  console.log(`Seeds verified: ${seedsPassed}/${SEEDS.length}\n`);

  // Step 2: Generate & verify all 24 stress-test widgets with concurrency 5
  const placements = packBoard(SPECS, 22);
  const results: any[] = new Array(SPECS.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < SPECS.length) {
      const idx = nextIdx++;
      const spec = SPECS[idx];
      const aes = aestheticById(spec.aesthetic);
      const gridPx = tilePixels(spec.w, spec.h);
      const modalPx = modalPixels(spec.w, spec.h, 480);
      const thumbPath = path.join(tilesDir, `${spec.id}.png`);
      const repairNotes: string[] = [];

      console.log(`[${idx + 1}/24] Generating ${spec.id} (${aes.short}, ${spec.w}x${spec.h}, ${spec.category}): "${spec.prompt}"`);
      let gen = await generateHtml({
        aesthetic: aes,
        prompt: spec.prompt,
        gridW: gridPx.width,
        gridH: gridPx.height,
        modalW: modalPx.width,
        modalH: modalPx.height,
      });

      let scanned = scanHtml(gen.html);
      let html = scanned.html;
      let attempts = 1;
      let v = scanned.ok
        ? await verifyBoth(browser, html, spec.w, spec.h, thumbPath)
        : {
            passed: false,
            checks: {
              grid: { noConsoleErrors: false, noPageErrors: false, nonBlank: false, noOverflow: false, noForbiddenChars: false, interactive: false },
              modal: { noConsoleErrors: false, noPageErrors: false, nonBlank: false, noOverflow: false, noForbiddenChars: false, interactive: false },
            },
            diagnostics: [`Static scan failed: ${scanned.reason}`],
          };

      while (!v.passed && attempts < 3) {
        attempts++;
        const diag = v.diagnostics.join("\n");
        repairNotes.push(`Attempt ${attempts - 1} failed: ${diag}`);
        console.log(`  -> Repairing ${spec.id} (attempt ${attempts}): ${v.diagnostics[0] || "check failed"}`);
        const rep = await repairHtml({
          aesthetic: aes,
          prompt: spec.prompt,
          html,
          failures: diag,
          gridW: gridPx.width,
          gridH: gridPx.height,
          modalW: modalPx.width,
          modalH: modalPx.height,
        });
        scanned = scanHtml(rep.html);
        html = scanned.html;
        if (scanned.ok) {
          v = await verifyBoth(browser, html, spec.w, spec.h, thumbPath);
        }
      }

      const pos = placements.get(spec.id) || { x: 0, y: 0 };
      console.log(`  => ${spec.id} ${v.passed ? "PASS" : "FAIL"} (attempts: ${attempts}) ${v.passed ? "" : v.diagnostics.join(" | ")}`);

      results[idx] = {
        id: spec.id,
        title: spec.title,
        prompt: spec.prompt,
        category: spec.category,
        aesthetic: spec.aesthetic,
        x: pos.x,
        y: pos.y,
        w: spec.w,
        h: spec.h,
        passed: v.passed,
        attempts,
        checks: v.checks,
        repairNotes,
        html,
      };
    }
  }

  await Promise.all(Array.from({ length: 5 }, () => worker()));

  const firstTry = results.filter((r) => r.passed && r.attempts === 1).length;
  const repaired = results.filter((r) => r.passed && r.attempts > 1).length;
  const totalPassed = results.filter((r) => r.passed).length;

  const outFile = path.join(process.cwd(), "data", "lab-board.json");
  writeFileSync(
    outFile,
    JSON.stringify(
      {
        generatedAt: Date.now(),
        summary: { total: results.length, passed: totalPassed, firstTry, repaired },
        widgets: results,
      },
      null,
      2,
    ),
  );
  console.log(`\n=== SUMMARY ===\nPassed: ${totalPassed}/24 (First try: ${firstTry}, Auto-repaired: ${repaired})\nSaved: ${outFile}`);

  // Step 3: Render high-res contact sheet of all 24 widgets
  const cardsHtml = results
    .map((r) => {
      const aes = aestheticById(r.aesthetic);
      const imgData = require("node:fs").readFileSync(path.join(tilesDir, `${r.id}.png`)).toString("base64");
      return `<div class="card">
        <div class="imgWrap"><img src="data:image/png;base64,${imgData}" /></div>
        <div class="meta">
          <div class="row1"><span class="tit">${r.title}</span><span class="badge ${r.passed ? "ok" : "bad"}">${r.passed ? "PASS" : "FAIL"}</span></div>
          <div class="row2"><span style="color:${aes.accent}">${aes.short}</span><span>${r.category.toUpperCase()}</span><span>${r.w}x${r.h}</span></div>
          <div class="pr">"${r.prompt.replace(/"/g, "'")}"</div>
        </div>
      </div>`;
    })
    .join("");

  const sheetHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}
    body{margin:0;padding:28px;background:#0b0b0e;color:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:20px;border-bottom:1px solid #23232a;padding-bottom:12px}
    h1{margin:0;font-size:24px;letter-spacing:-.02em}
    .stats{font-family:ui-monospace,monospace;font-size:13px;color:#a1a1aa}
    .grid{display:grid;grid-template-columns:repeat(6,1fr);gap:14px}
    .card{background:#141419;border:1px solid #26262f;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}
    .imgWrap{height:150px;background:#08080a;display:flex;align-items:center;justify-content:center;padding:8px;overflow:hidden}
    .imgWrap img{max-width:100%;max-height:100%;border-radius:6px;object-fit:contain;box-shadow:0 4px 12px rgba(0,0,0,.45)}
    .meta{padding:10px;display:flex;flex-direction:column;gap:4px}
    .row1{display:flex;justify-content:space-between;align-items:center;gap:6px}
    .tit{font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .badge{font-family:ui-monospace,monospace;font-size:9px;padding:2px 5px;border-radius:4px;font-weight:700}
    .badge.ok{background:rgba(44,154,75,.2);color:#4ade80}
    .badge.bad{background:rgba(215,25,33,.2);color:#f87171}
    .row2{display:flex;gap:8px;font-family:ui-monospace,monospace;font-size:9px;color:#a1a1aa;text-transform:uppercase}
    .pr{font-size:10px;color:#71717a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}
  </style></head><body>
    <header>
      <h1>FOREVER27 v2 LAB / 24-WIDGET STRESS TEST CONTACT SHEET</h1>
      <div class="stats">${totalPassed}/24 VERIFIED / FIRST TRY: ${firstTry} / AUTO-REPAIRED: ${repaired}</div>
    </header>
    <div class="grid">${cardsHtml}</div>
  </body></html>`;

  const sheetCtx = await browser.newContext({ viewport: { width: 1920, height: 1200 }, deviceScaleFactor: 1 });
  const sheetPage = await sheetCtx.newPage();
  await sheetPage.setContent(sheetHtml, { waitUntil: "load" });
  await sheetPage.screenshot({ path: path.join(shotsDir, "lab-contact-sheet.png"), fullPage: true });
  await sheetCtx.close();
  await browser.close();
  console.log(`Saved contact sheet: ${path.join(shotsDir, "lab-contact-sheet.png")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
