import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const jobPath = process.env.FG_JOB || path.join(here, "job.json");
const cfg = JSON.parse(fs.readFileSync(jobPath, "utf8"));
const chromePath = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const harness = fs.readFileSync(path.join(here, "harness.html"));

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(harness);
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

const t0 = Date.now();
const server = await startServer();
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});
const checks = {};
const log = [];

async function runAt(w, h, label) {
  const ctx = await browser.newContext({ viewport: { width: w + 20, height: h + 20 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const outerErrors = [];
  page.on("pageerror", (e) => outerErrors.push(String(e)));
  const port = server.address().port;
  await page.goto("http://127.0.0.1:" + port + "/harness.html");
  await page.evaluate(
    ({ html, w, h }) => {
      const f = document.getElementById("w");
      f.width = w;
      f.height = h;
      f.srcdoc = html;
    },
    { html: cfg.html, w, h },
  );
  const frameEl = await page.$("#w");
  await page.waitForTimeout(1200);
  const frame = await frameEl.contentFrame();
  const loaded = !!frame;
  const info = loaded
    ? await frame.evaluate(() => {
        const b = document.body;
        const d = document.documentElement;
        const text = (b.innerText || "").trim().length;
        const painted = [...b.querySelectorAll("*")].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 4 && r.height > 4;
        }).length;
        const canvases = [...b.querySelectorAll("canvas")];
        let canvasPainted = false;
        for (const c of canvases) {
          try {
            const g = c.getContext("2d");
            if (g) {
              const p = g.getImageData(0, 0, c.width, c.height).data;
              const first = [p[0], p[1], p[2], p[3]];
              for (let i = 0; i < p.length; i += 16) {
                if (p[i] !== first[0] || p[i + 1] !== first[1] || p[i + 2] !== first[2] || p[i + 3] !== first[3]) {
                  canvasPainted = true;
                  break;
                }
              }
            }
          } catch {
            canvasPainted = true;
          }
        }
        const overflow = d.scrollWidth > innerWidth + 1 || d.scrollHeight > innerHeight + 1;
        return { text, painted, canvasPainted, overflow, snapshot: b.innerHTML };
      })
    : null;
  const shot1 = await frameEl.screenshot();
  const baseSnapshot = info ? info.snapshot : "";
  let interactive = false;
  // Check DOM/pixel diff after EACH interaction step so toggles and short
  // animations cannot cancel each other out across multiple clicks.
  async function checkChanged() {
    if (!loaded || interactive) return;
    try {
      const snap = await frame.evaluate(() => document.body.innerHTML);
      const shot = await frameEl.screenshot();
      if (snap !== baseSnapshot || Buffer.compare(shot1, shot) !== 0) interactive = true;
    } catch {}
  }
  async function settle(ms) {
    await page.waitForTimeout(ms);
    await checkChanged();
  }

  await page.mouse.click(10 + w / 2, 10 + h / 2);
  await settle(350);

  if (loaded && !interactive) {
    // Prioritize real interactive controls ahead of generic canvas/svg so
    // decorative <svg> art is not clicked instead of actual buttons.
    const groups = [
      'button, [role="button"], input, select, [onclick], [tabindex]',
      'a, canvas, svg',
    ];
    for (const sel of groups) {
      if (interactive) break;
      let els = [];
      try {
        els = await frame.$$(sel);
      } catch {}
      for (const el of els.slice(0, 4)) {
        try {
          const box = await el.boundingBox();
          if (!box || box.width < 2 || box.height < 2) continue;
          await el.click({ timeout: 1500 });
        } catch {}
        await settle(300);
        if (interactive) break;
      }
    }
  }

  if (!interactive) {
    await page.mouse.move(10 + w * 0.3, 10 + h * 0.5);
    await page.mouse.down();
    await page.mouse.move(10 + w * 0.7, 10 + h * 0.5, { steps: 6 });
    await page.mouse.up();
    await settle(300);
  }
  if (!interactive) {
    await page.keyboard.press("Space").catch(() => {});
    await settle(700);
  } else {
    await page.keyboard.press("Space").catch(() => {});
    await page.waitForTimeout(300);
  }
  const shot2 = await frameEl.screenshot();
  const fg = await page.evaluate(() => window.__fg);
  checks[label] = {
    loaded,
    noConsoleErrors: fg.consoleErrors.length === 0,
    noPageErrors: fg.pageErrors.length === 0 && outerErrors.length === 0,
    nonBlank: !!info && (info.text > 0 || info.painted >= 2 || info.canvasPainted),
    noOverflow: !!info && !info.overflow,
    noNetwork: fg.netAttempts.length === 0,
    interactive: loaded && interactive,
  };
  log.push(...fg.consoleErrors, ...fg.pageErrors, ...outerErrors, ...fg.netAttempts.map((n) => "blocked network: " + n));
  const previewPath = process.env.FG_PREVIEW || path.join(here, "preview.png");
  if (label === "modal") fs.writeFileSync(previewPath, shot2);
  await ctx.close();
}

try {
  await runAt(cfg.gridW, cfg.gridH, "grid");
  await runAt(cfg.modalW, cfg.modalH, "modal");
} catch (err) {
  log.push(String(err && err.message ? err.message : err));
  checks.engine = {
    loaded: false,
    noConsoleErrors: false,
    noPageErrors: false,
    nonBlank: false,
    noOverflow: false,
    noNetwork: false,
    interactive: false,
  };
}

await browser.close();
server.close();
const passed = Object.values(checks).every((c) => Object.values(c).every(Boolean));
console.log(JSON.stringify({ passed, checks, log: log.slice(0, 40), runMs: Date.now() - t0 }));
