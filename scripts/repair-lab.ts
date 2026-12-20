import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";
import { aestheticById } from "../lib/aesthetics";
import { generateHtml, repairHtml } from "../lib/generate/llm";
import { scanHtml } from "../lib/scan";
import { modalPixels, tilePixels } from "../lib/types";

function findChrome(): string {
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    path.join(process.env.HOME || "/home/box", ".cache/ms-playwright/chromium-1259/chrome-linux/chrome"),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  return "/usr/bin/google-chrome";
}

async function verifyAtSize(browser: Browser, html: string, width: number, height: number, shotPath?: string) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err.message || err)));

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

  // Click first visible button if any, PLUS click center of viewport
  const btn = await page.$("button:visible, [role=button]:visible");
  if (btn) {
    try {
      await btn.click({ timeout: 1200 });
    } catch {}
  }
  await page.mouse.move(width * 0.5, height * 0.5);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.waitForTimeout(450);

  const afterHtml = await page.evaluate(() => document.body.innerHTML);
  const shot2 = await page.screenshot({ type: "png" });
  if (shotPath) writeFileSync(shotPath, shot2);
  await context.close();

  const changed = afterHtml !== before.htmlSnap || Buffer.compare(shot1, shot2) !== 0;
  const noOverflow = !before.rootOverflow && before.clippedEls.length === 0;
  const diagnostics: string[] = [];
  if (consoleErrors.length) diagnostics.push(`Console errors: ${consoleErrors.join("; ")}`);
  if (pageErrors.length) diagnostics.push(`Page errors: ${pageErrors.join("; ")}`);
  if (!before.nonBlank) diagnostics.push("Rendered blank");
  if (!noOverflow) {
    diagnostics.push(`Overflow/clipping at ${width}x${height}: rootOverflow=${before.rootOverflow}, clipped=[${before.clippedEls.join(", ")}]`);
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
  const passed = Object.values(gridRes.checks).every(Boolean) && Object.values(modalRes.checks).every(Boolean);
  return {
    passed,
    checks: { grid: gridRes.checks, modal: modalRes.checks },
    diagnostics: [...gridRes.diagnostics, ...modalRes.diagnostics],
  };
}

async function main() {
  const dataPath = path.join(process.cwd(), "data", "lab-board.json");
  const shotsDir = "/workspace/forever27-shots";
  const tilesDir = path.join(shotsDir, "lab-tiles");
  mkdirSync(tilesDir, { recursive: true });

  const board = JSON.parse(readFileSync(dataPath, "utf8"));
  const widgets: any[] = board.widgets;

  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  const toFix = widgets.filter((w) => !w.passed);
  console.log(`Loaded ${widgets.length} widgets (${widgets.length - toFix.length} already passed, ${toFix.length} to re-verify/repair)`);

  let nextIdx = 0;
  async function worker() {
    while (nextIdx < toFix.length) {
      const w = toFix[nextIdx++];
      const aes = aestheticById(w.aesthetic);
      const gridPx = tilePixels(w.w, w.h);
      const modalPx = modalPixels(w.w, w.h, 480);
      const thumbPath = path.join(tilesDir, `${w.id}.png`);

      // First re-verify existing HTML with fixed scan & click harness
      let scanned = scanHtml(w.html);
      let html = scanned.html;
      let v = scanned.ok
        ? await verifyBoth(browser, html, w.w, w.h, thumbPath)
        : { passed: false, checks: w.checks, diagnostics: [scanned.reason] };

      if (v.passed) {
        console.log(`  ${w.id} (${w.title}): PASS on re-verify!`);
        w.html = html;
        w.passed = true;
        w.checks = v.checks;
        continue;
      }

      let round = 0;
      while (!v.passed && round < 3) {
        round++;
        const diag = v.diagnostics.join("\n");
        console.log(`  ${w.id} (${w.title}) repair round ${round}: ${v.diagnostics[0]}`);
        w.repairNotes = [...(w.repairNotes || []), `Repair ${round}: ${diag}`];

        const rep =
          round === 3 || !scanned.ok
            ? await generateHtml({
                aesthetic: aes,
                prompt: `${w.prompt}. IMPORTANT: Keep layout strictly inside ${gridPx.width}x${gridPx.height}px with zero overflow, zero external resources, and make clicking anywhere immediately produce a clear visible change.`,
                gridW: gridPx.width,
                gridH: gridPx.height,
                modalW: modalPx.width,
                modalH: modalPx.height,
              })
            : await repairHtml({
                aesthetic: aes,
                prompt: w.prompt,
                html,
                failures: diag,
                gridW: gridPx.width,
                gridH: gridPx.height,
                modalW: modalPx.width,
                modalH: modalPx.height,
              });

        scanned = scanHtml(rep.html);
        html = scanned.html;
        w.attempts = (w.attempts || 1) + 1;
        if (scanned.ok) {
          v = await verifyBoth(browser, html, w.w, w.h, thumbPath);
        } else {
          v = { passed: false, checks: w.checks, diagnostics: [scanned.reason] };
        }
      }

      w.html = html;
      w.passed = v.passed;
      w.checks = v.checks;
      console.log(`  => ${w.id} (${w.title}): ${v.passed ? "PASS" : "FAIL"} ${v.passed ? "" : v.diagnostics.join(" | ")}`);
    }
  }

  await Promise.all(Array.from({ length: 5 }, () => worker()));

  // Make sure every single widget has a PNG thumbnail
  for (const w of widgets) {
    const thumbPath = path.join(tilesDir, `${w.id}.png`);
    if (!existsSync(thumbPath)) {
      const modalPx = modalPixels(w.w, w.h, 480);
      await verifyAtSize(browser, w.html, modalPx.width, modalPx.height, thumbPath);
    }
  }

  const firstTry = widgets.filter((r) => r.passed && r.attempts === 1).length;
  const repaired = widgets.filter((r) => r.passed && r.attempts > 1).length;
  const totalPassed = widgets.filter((r) => r.passed).length;

  writeFileSync(
    dataPath,
    JSON.stringify(
      {
        generatedAt: Date.now(),
        summary: { total: widgets.length, passed: totalPassed, firstTry, repaired },
        widgets,
      },
      null,
      2,
    ),
  );

  // Render high-res contact sheet of all 24 widgets
  const cardsHtml = widgets
    .map((r) => {
      const aes = aestheticById(r.aesthetic);
      const imgData = readFileSync(path.join(tilesDir, `${r.id}.png`)).toString("base64");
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

  console.log(`\n=== FINAL LAB SUMMARY ===\nPassed: ${totalPassed}/24 (First try: ${firstTry}, Auto-repaired: ${repaired})\nContact sheet: ${path.join(shotsDir, "lab-contact-sheet.png")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
