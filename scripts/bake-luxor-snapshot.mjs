import { LuxorSandbox, stdoutText, stderrText, isSuccess } from "@luxorai/sandbox";
import { readFileSync } from "node:fs";
import path from "node:path";

const key = process.env.LUXOR_API_KEY || process.env.LUXOR_AUTH_TOKEN || "";
if (!key.startsWith("lx_") && !key.startsWith("tk_")) {
  console.error("Set LUXOR_API_KEY to a key starting with lx_ or tk_.");
  process.exit(1);
}

function describe(label, res) {
  const out = stdoutText(res).trim();
  const err = stderrText(res).trim();
  return label + " " + res.status + " exit=" + res.exitCode + (out ? "\n" + out.slice(-3000) : "") + (err ? "\nstderr:\n" + err.slice(-3000) : "");
}

const sandbox = new LuxorSandbox();
const builder = await sandbox.createAndWait({ name: "fg-chrome-builder", diskSizeGb: 10, maxDurationMs: 1_200_000 });
let exitCode = 0;
try {
  // Free and restricted-network sandboxes answer plain http:// package downloads with 403,
  // so switch the Ubuntu apt sources to https:// before installing Chrome and its dependencies.
  const install = await builder.exec("bash", {
    timeoutMs: 600_000,
    args: [
      "-lc",
      `set -e
export DEBIAN_FRONTEND=noninteractive
sudo sed -i 's|http://|https://|g' /etc/apt/sources.list.d/ubuntu.sources
sudo apt-get update -qq
if ! curl -fsSL -o /home/tenki/google-chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb; then
  npx --yes playwright install --with-deps chromium
else
  sudo -E apt-get install -y -qq --no-install-recommends /home/tenki/google-chrome.deb
fi
cd /home/tenki && npm init -y >/dev/null && npm i playwright-core@1.66.1 >/dev/null
mkdir -p /home/tenki/verify
test -d /home/tenki/node_modules/playwright-core
CHROME=""
for c in /usr/bin/google-chrome /usr/bin/google-chrome-stable; do [ -x "$c" ] && CHROME="$c"; done
if [ -z "$CHROME" ]; then CHROME="$(ls /home/tenki/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1)"; fi
test -n "$CHROME" && test -x "$CHROME"
echo "CHROME_BIN=$CHROME"
"$CHROME" --version
`,
    ],
  });
  console.log(describe("install:", install));
  if (!isSuccess(install.status)) {
    throw new Error("Chromium install failed inside the builder; not taking a snapshot.");
  }
  const chromeBin = (stdoutText(install).match(/CHROME_BIN=(\S+)/) || [])[1];
  if (!chromeBin) throw new Error("Could not locate the installed browser binary; not taking a snapshot.");
  await builder.writeFile("/home/tenki/verify/chrome-path", chromeBin + "\n");
  await builder.writeFile("/home/tenki/verify/harness.html", readFileSync(path.join(process.cwd(), "lib/verify/harness.html")));
  await builder.writeFile("/home/tenki/verify/verify.mjs", readFileSync(path.join(process.cwd(), "lib/verify/verify.mjs")));

  // Smoke test: launch the browser headless through playwright-core before snapshotting.
  const smoke = await builder.exec("bash", {
    timeoutMs: 120_000,
    args: [
      "-lc",
      `cd /home/tenki && NODE_PATH=/home/tenki/node_modules node --input-type=module -e '
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.SMOKE_CHROME, headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
const p = await b.newPage();
await p.setContent("<h1>ok</h1>");
const png = await p.screenshot();
console.log("smoke ok", b.version(), "png bytes", png.length);
await b.close();
'`,
    ],
    env: { SMOKE_CHROME: chromeBin },
  });
  console.log(describe("smoke:", smoke));
  if (!isSuccess(smoke.status)) throw new Error("Headless browser smoke test failed; not taking a snapshot.");

  const snap = await sandbox.createSnapshotAndWait(builder.id, { name: "forever-grid-chrome", timeoutMs: 600_000 });
  try {
    const durable = await sandbox.waitForSnapshotDurable(snap.id, 600_000);
    console.log("snapshot durability:", durable.durabilityState ?? durable.state);
  } catch (err) {
    console.log("snapshot durability wait:", err instanceof Error ? err.message : String(err));
  }
  console.log("LUXOR_CHROME_SNAPSHOT_ID=" + snap.id);
} catch (err) {
  exitCode = 1;
  console.error(err instanceof Error ? err.message : String(err));
} finally {
  await builder.close();
  sandbox.close();
}
process.exit(exitCode);
