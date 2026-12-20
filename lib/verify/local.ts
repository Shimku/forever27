import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { VerifyJob, VerifyResult } from "./types";

function asset(name: string) {
  return path.join(process.cwd(), "lib", "verify", name);
}

export async function verifyLocal(job: VerifyJob): Promise<VerifyResult> {
  const t0 = Date.now();
  const dir = mkdtempSync(path.join(tmpdir(), "fg-verify-"));
  writeFileSync(path.join(dir, "job.json"), JSON.stringify(job));
  const previewPath = path.join(dir, "preview.png");

  const result = await new Promise<{ stdout: string; stderr: string; code: number | null }>((resolve) => {
    const child = spawn(process.execPath, [asset("verify.mjs")], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        FG_JOB: path.join(dir, "job.json"),
        FG_PREVIEW: previewPath,
        CHROME_PATH: process.env.CHROME_PATH || "/usr/bin/google-chrome",
        NODE_PATH: path.join(process.cwd(), "node_modules"),
      },
      timeout: 28_000,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += String(d);
    });
    child.stderr.on("data", (d) => {
      stderr += String(d);
    });
    child.on("close", (code) => resolve({ stdout, stderr, code }));
    child.on("error", (err) => resolve({ stdout, stderr: String(err), code: 1 }));
  });

  let parsed: { passed?: boolean; checks?: VerifyResult["checks"]; log?: string[]; runMs?: number } = {};
  try {
    const line = result.stdout.trim().split("\n").filter(Boolean).pop() || "{}";
    parsed = JSON.parse(line);
  } catch {
    parsed = { passed: false, checks: {}, log: [result.stdout, result.stderr] };
  }

  let preview: Buffer | null = null;
  if (existsSync(previewPath)) preview = readFileSync(previewPath);

  return {
    engine: "local_preflight",
    sandboxId: null,
    snapshotId: null,
    bootMs: 0,
    runMs: parsed.runMs ?? Date.now() - t0,
    totalMs: Date.now() - t0,
    passed: !!parsed.passed && result.code === 0,
    checks: parsed.checks ?? {},
    log: [...(parsed.log || []), result.stderr].filter(Boolean).join("\n").slice(0, 8000),
    preview,
  };
}
