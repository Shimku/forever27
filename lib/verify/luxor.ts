import { readFileSync } from "node:fs";
import path from "node:path";
import { LuxorSandbox, stdoutText, stderrText } from "@luxorai/sandbox";
import type { VerifyJob, VerifyResult } from "./types";

function asset(name: string) {
  return readFileSync(path.join(process.cwd(), "lib", "verify", name));
}

export function luxorConfigured() {
  const key = process.env.LUXOR_API_KEY || process.env.LUXOR_AUTH_TOKEN || "";
  return key.startsWith("lx_") || key.startsWith("tk_");
}

export async function verifyInLuxor(job: VerifyJob): Promise<VerifyResult> {
  const sandbox = new LuxorSandbox();
  const t0 = Date.now();
  const snapshotId = process.env.LUXOR_CHROME_SNAPSHOT_ID || undefined;
  const session = await sandbox.createAndWait({
    name: "fg-verify-" + job.id,
    snapshotId,
    allowInbound: false,
    maxDurationMs: 300_000,
  });
  const bootMs = Date.now() - t0;
  try {
    await session.writeFile("/home/tenki/verify/job.json", JSON.stringify(job));
    await session.writeFile("/home/tenki/verify/harness.html", asset("harness.html"));
    await session.writeFile("/home/tenki/verify/verify.mjs", asset("verify.mjs"));
    if (!snapshotId) {
      await session.exec("bash", {
        timeoutMs: 180_000,
        args: [
          "-lc",
          `set -e
mkdir -p /home/tenki/verify
cd /home/tenki
if [ ! -x /usr/bin/google-chrome ]; then
  (curl -fsSL -o /home/tenki/google-chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && sudo -E apt-get install -y -qq --no-install-recommends /home/tenki/google-chrome.deb) || npx --yes playwright install --with-deps chromium
fi
cd /home/tenki && npm init -y >/dev/null 2>&1 || true
npm i playwright-core@latest >/dev/null
`,
        ],
      });
    }
    await session.exec("bash", {
      args: ["-lc", "mkdir -p /home/tenki/verify"],
    });
    const res = await session.exec("node", {
      args: ["/home/tenki/verify/verify.mjs"],
      timeoutMs: 30_000,
      env: {
        NODE_PATH: "/home/tenki/node_modules",
        CHROME_PATH: snapshotId ? "/usr/bin/google-chrome" : "/usr/bin/google-chrome",
        FG_JOB: "/home/tenki/verify/job.json",
        FG_PREVIEW: "/home/tenki/verify/preview.png",
      },
    });
    const text = stdoutText(res).trim();
    const out = JSON.parse(text.split("\n").pop() || "{}") as {
      passed?: boolean;
      checks?: VerifyResult["checks"];
      log?: string[];
      runMs?: number;
    };
    let preview: Buffer | null = null;
    try {
      preview = Buffer.from(await session.readFile("/home/tenki/verify/preview.png"));
    } catch {
      preview = null;
    }
    return {
      engine: "luxor",
      sandboxId: session.id,
      snapshotId: snapshotId ?? null,
      bootMs,
      runMs: out.runMs ?? res.durationMs,
      totalMs: Date.now() - t0,
      passed: !!out.passed,
      checks: out.checks ?? {},
      log: [...(out.log || []), stderrText(res)].join("\n").slice(0, 8000),
      preview,
    };
  } finally {
    await session.close();
  }
}
