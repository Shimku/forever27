import { pickAesthetic } from "./aesthetics";
import { addSpend, createHold, getHold, inBounds, insertDraft, insertTile, insertVerification, listVisibleTiles, logEvent, plotFree, releaseHold, spendSince, tilesSince } from "./db/repo";
import { demoWidget } from "./generate/demo";
import { generateHtml, llmConfigured, repairHtml } from "./generate/llm";
import { nid } from "./ids";
import { hmac } from "./secret";
import { moderatePrompt, sanitizeText } from "./moderate";
import { scanHtml } from "./scan";
import { modalPixels, tilePixels } from "./types";
import { verifyWidget } from "./verify";
import { claimsForViewer, markTileUsed, previewQuotaState, quotaState } from "./visitor";

export type PlaceInput = {
  prompt: string;
  x: number;
  y: number;
  w: number;
  h: number;
  aesthetic?: string | null;
  styleHint?: string | null;
  authorName?: string | null;
  dedication?: string | null;
  fingerprint?: string | null;
  holdId?: string | null;
  visitor: { id: string; ipHash: string; fingerprintHash: string | null };
  admin: boolean;
};

export type Stage = { stage: string; detail?: string; ms?: number };

function startOfHour() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  return d.getTime();
}
function startOfDay() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export async function capsBlocked() {
  const dailyCap = Number(process.env.DAILY_TILE_CAP || 300);
  const hourlyCap = Number(process.env.HOURLY_TILE_CAP || 40);
  const usdCap = Number(process.env.DAILY_USD_CAP || 8);
  const dayTiles = await tilesSince(startOfDay());
  const hourTiles = await tilesSince(startOfHour());
  const spend = await spendSince(startOfDay());
  if (dayTiles >= dailyCap || hourTiles >= hourlyCap || spend.usd >= usdCap) {
    return "The studio is resting. Back soon.";
  }
  return null;
}

export async function runPlace(input: PlaceInput, emit: (s: Stage) => void) {
  const prompt = sanitizeText(input.prompt.trim());
  const bad = moderatePrompt(prompt);
  if (bad) return { ok: false as const, error: bad };

  const authorName = input.authorName ? sanitizeText(input.authorName.trim()).slice(0, 32) || null : null;
  const dedication = input.dedication ? sanitizeText(input.dedication.trim()).slice(0, 100) || null : null;
  const styleHint = input.styleHint ? sanitizeText(input.styleHint.trim()).slice(0, 100) || null : null;

  const capped = await capsBlocked();
  if (capped && !input.admin) return { ok: false as const, error: capped };

  const quota = await quotaState(input.visitor, input.admin);
  if (!quota.allowed) return { ok: false as const, error: quota.reason || "You have used all 3 tiles on this wall.", existingTileId: quota.existingTileId };

  let holdId = input.holdId || null;
  if (holdId) {
    const hold = await getHold(holdId, input.visitor.id);
    if (!hold || hold.x !== input.x || hold.y !== input.y || hold.w !== input.w || hold.h !== input.h) {
      return { ok: false as const, error: "Plot hold expired." };
    }
  } else {
    const hold = await createHold(input.visitor.id, input.x, input.y, input.w, input.h);
    if (!hold) return { ok: false as const, error: "Taken" };
    holdId = hold.id;
  }

  const free = await plotFree(input.x, input.y, input.w, input.h, input.visitor.id, holdId);
  if (!free) return { ok: false as const, error: "Taken" };

  const tileId = nid(10);
  const neighbors = (await listVisibleTiles())
    .filter((t) => {
      const adjX = t.x + t.w === input.x || input.x + input.w === t.x;
      const overlapY = t.y < input.y + input.h && input.y < t.y + t.h;
      const adjY = t.y + t.h === input.y || input.y + input.h === t.y;
      const overlapX = t.x < input.x + input.w && input.x < t.x + t.w;
      return (adjX && overlapY) || (adjY && overlapX);
    })
    .map((t) => t.aesthetic);

  const aesthetic = pickAesthetic(styleHint || prompt, tileId, input.aesthetic, neighbors);
  const freeform = !input.aesthetic || input.aesthetic === "auto" || input.aesthetic === "custom";
  const storedAesthetic = styleHint ? "custom" : freeform ? aesthetic.id : aesthetic.id;
  const grid = tilePixels(input.w, input.h);
  const modal = modalPixels(input.w, input.h);

  emit({ stage: "Drawing widget" });
  let html = "";
  let title = prompt.slice(0, 32);
  let demo = false;

  if (llmConfigured()) {
    try {
      const gen = await generateHtml({
        aesthetic,
        prompt,
        styleHint,
        freeform,
        gridW: grid.width,
        gridH: grid.height,
        modalW: modal.width,
        modalH: modal.height,
      });
      html = gen.html;
      await addSpend("llm", gen.tokens, 0.03);
    } catch (err) {
      await logEvent("llm_error", null, { error: err instanceof Error ? err.message : String(err) });
      if (holdId) await releaseHold(holdId);
      return {
        ok: false as const,
        error: "Widget generator is temporarily unavailable. Please try again in a moment.",
      };
    }
  } else {
    const fallback = demoWidget(prompt, aesthetic);
    html = fallback.html;
    title = fallback.title;
    demo = true;
  }

  let scanned = scanHtml(html);
  if (!scanned.ok && llmConfigured() && !demo) {
    emit({ stage: "Fixing one thing" });
    const repaired = await repairHtml({
      aesthetic,
      prompt,
      styleHint,
      freeform,
      html,
      failures: scanned.reason,
      gridW: grid.width,
      gridH: grid.height,
      modalW: modal.width,
      modalH: modal.height,
    });
    html = repaired.html;
    await addSpend("repair", repaired.tokens, 0.03);
    scanned = scanHtml(html);
  }
  if (!scanned.ok) {
    if (holdId) await releaseHold(holdId);
    if (holdId) await releaseHold(holdId);
    return { ok: false as const, error: "That one did not pass. Try again." };
  }
  html = scanned.html;

  const luxorOn = Boolean(process.env.LUXOR_API_KEY);
  emit({ stage: luxorOn ? "Booting Luxor VM" : "Checking in headless browser" });
  const tVerify = Date.now();
  let result = await verifyWidget({
    id: tileId,
    html,
    gridW: grid.width,
    gridH: grid.height,
    modalW: modal.width,
    modalH: modal.height,
  });
  emit({
    stage: result.engine === "luxor"
      ? (result.passed ? `Verified in Luxor (${result.bootMs}ms boot)` : "Checking in Chrome 159")
      : "Checking",
    ms: Date.now() - tVerify,
  });

  let attempt = 1;
  if (!result.passed && llmConfigured() && !demo) {
    emit({ stage: luxorOn ? "Auto-repairing for Luxor" : "Fixing one thing" });
    const failures = JSON.stringify(result.checks) + "\n" + result.log;
    const repaired = await repairHtml({
      aesthetic,
      prompt,
      styleHint,
      freeform,
      html,
      failures,
      gridW: grid.width,
      gridH: grid.height,
      modalW: modal.width,
      modalH: modal.height,
    });
    await addSpend("repair", repaired.tokens, 0.03);
    const again = scanHtml(repaired.html);
    if (again.ok) {
      html = again.html;
      attempt = 2;
      emit({ stage: luxorOn ? "Re-checking in Chrome 159" : "Re-checking" });
      result = await verifyWidget({
        id: tileId,
        html,
        gridW: grid.width,
        gridH: grid.height,
        modalW: modal.width,
        modalH: modal.height,
      });
    }
  }

  if (!result.passed) {
    await insertVerification({
      tileId,
      attempt,
      engine: result.engine,
      sandboxId: result.sandboxId,
      snapshotId: result.snapshotId,
      bootMs: result.bootMs,
      runMs: result.runMs,
      totalMs: result.totalMs,
      checks: result.checks,
      log: result.log,
      passed: false,
    });
    return { ok: false as const, error: "That one did not pass. Try again." };
  }

  if (result.engine === "luxor") await addSpend("luxor", result.totalMs / 1000, 0.0015);

  const status = result.engine === "luxor" ? "verified" : "unverified_local";
  await insertTile({
    id: tileId,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
    prompt,
    title: sanitizeText(title),
    aesthetic: storedAesthetic,
    html,
    status,
    kind: input.admin ? "admin" : "visitor",
    authorHash: hmac(input.visitor.id),
    authorName,
    dedication,
    demo,
    previewPng: result.preview ? result.preview.toString("base64") : null,
  });
  await insertVerification({
    tileId,
    attempt: 1,
    engine: result.engine,
    sandboxId: result.sandboxId,
    snapshotId: result.snapshotId,
    bootMs: result.bootMs,
    runMs: result.runMs,
    totalMs: result.totalMs,
    checks: result.checks,
    log: result.log,
    passed: true,
  });
  if (attempt === 2) {
    await insertVerification({
      tileId,
      attempt: 2,
      engine: result.engine,
      sandboxId: result.sandboxId,
      snapshotId: result.snapshotId,
      bootMs: result.bootMs,
      runMs: result.runMs,
      totalMs: result.totalMs,
      checks: result.checks,
      log: result.log,
      passed: true,
    });
  }
  if (holdId) await releaseHold(holdId);
  if (!input.admin) await markTileUsed(input.visitor.id);
  await logEvent("placed", tileId, { aesthetic: aesthetic.id, demo, engine: result.engine });
  emit({ stage: "Placed" });
  return {
    ok: true as const,
    tile: {
      id: tileId,
      title,
      aesthetic: storedAesthetic,
      status,
      demo,
      engine: result.engine,
      totalMs: result.totalMs,
      sandboxId: result.sandboxId,
    },
  };
}


export async function runPreview(input: PlaceInput, emit: (s: Stage) => void) {
  const prompt = sanitizeText(input.prompt.trim());
  const bad = moderatePrompt(prompt);
  if (bad) return { ok: false as const, error: bad };

  if (!inBounds(input.x, input.y, input.w, input.h)) {
    return { ok: false as const, error: "Invalid plot dimensions." };
  }

  const authorName = input.authorName ? sanitizeText(input.authorName.trim()).slice(0, 32) || null : null;
  const dedication = input.dedication ? sanitizeText(input.dedication.trim()).slice(0, 100) || null : null;
  const styleHint = input.styleHint ? sanitizeText(input.styleHint.trim()).slice(0, 100) || null : null;

  const capped = await capsBlocked();
  if (capped && !input.admin) return { ok: false as const, error: capped };

  const quota = await previewQuotaState(input.visitor, input.admin);
  if (!quota.allowed) {
    return {
      ok: false as const,
      error: quota.reason || "No preview tries remaining.",
      existingTileId: quota.existingTileId,
    };
  }

  const draftId = "dr_" + nid(10);
  const neighbors = (await listVisibleTiles())
    .filter((t) => {
      const adjX = t.x + t.w === input.x || input.x + input.w === t.x;
      const overlapY = t.y < input.y + input.h && input.y < t.y + t.h;
      const adjY = t.y + t.h === input.y || input.y + input.h === t.y;
      const overlapX = t.x < input.x + input.w && input.x < t.x + t.w;
      return (adjX && overlapY) || (adjY && overlapX);
    })
    .map((t) => t.aesthetic);

  const aesthetic = pickAesthetic(styleHint || prompt, draftId, input.aesthetic, neighbors);
  const freeform = !input.aesthetic || input.aesthetic === "auto" || input.aesthetic === "custom";
  const storedAesthetic = styleHint ? "custom" : aesthetic.id;
  const grid = tilePixels(input.w, input.h);
  const modal = modalPixels(input.w, input.h);

  emit({ stage: "Drawing widget" });
  let html = "";
  let title = prompt.slice(0, 32);
  let demo = false;

  if (llmConfigured()) {
    try {
      const gen = await generateHtml({
        aesthetic,
        prompt,
        styleHint,
        freeform,
        gridW: grid.width,
        gridH: grid.height,
        modalW: modal.width,
        modalH: modal.height,
      });
      html = gen.html;
      await addSpend("llm", gen.tokens, 0.03);
    } catch (err) {
      await logEvent("llm_error", null, { error: err instanceof Error ? err.message : String(err) });
      if (input.holdId) await releaseHold(input.holdId);
      return {
        ok: false as const,
        error: "Widget generator is temporarily unavailable. Please try again in a moment.",
      };
    }
  } else {
    const fallback = demoWidget(prompt, aesthetic);
    html = fallback.html;
    title = fallback.title;
    demo = true;
  }

  let scanned = scanHtml(html);
  if (!scanned.ok && llmConfigured() && !demo) {
    emit({ stage: "Fixing one thing" });
    const repaired = await repairHtml({
      aesthetic,
      prompt,
      styleHint,
      freeform,
      html,
      failures: scanned.reason,
      gridW: grid.width,
      gridH: grid.height,
      modalW: modal.width,
      modalH: modal.height,
    });
    html = repaired.html;
    await addSpend("repair", repaired.tokens, 0.03);
    scanned = scanHtml(html);
  }
  if (!scanned.ok) {
    if (input.holdId) await releaseHold(input.holdId);
    return { ok: false as const, error: "That one did not pass. Try again." };
  }
  html = scanned.html;

  const luxorOn = Boolean(process.env.LUXOR_API_KEY);
  emit({ stage: luxorOn ? "Booting Luxor VM" : "Checking in headless browser" });
  const tVerify = Date.now();
  let result = await verifyWidget({
    id: draftId,
    html,
    gridW: grid.width,
    gridH: grid.height,
    modalW: modal.width,
    modalH: modal.height,
  });
  emit({
    stage:
      result.engine === "luxor"
        ? result.passed
          ? `Verified in Luxor (${result.bootMs}ms boot)`
          : "Checking in Chrome 159"
        : "Checking",
    ms: Date.now() - tVerify,
  });

  let attempt = 1;
  if (!result.passed && llmConfigured() && !demo) {
    emit({ stage: luxorOn ? "Auto-repairing for Luxor" : "Fixing one thing" });
    const failures = JSON.stringify(result.checks) + "\n" + result.log;
    const repaired = await repairHtml({
      aesthetic,
      prompt,
      styleHint,
      freeform,
      html,
      failures,
      gridW: grid.width,
      gridH: grid.height,
      modalW: modal.width,
      modalH: modal.height,
    });
    await addSpend("repair", repaired.tokens, 0.03);
    const again = scanHtml(repaired.html);
    if (again.ok) {
      html = again.html;
      attempt = 2;
      emit({ stage: luxorOn ? "Re-checking in Chrome 159" : "Re-checking" });
      result = await verifyWidget({
        id: draftId,
        html,
        gridW: grid.width,
        gridH: grid.height,
        modalW: modal.width,
        modalH: modal.height,
      });
    }
  }

  if (!result.passed) {
    if (input.holdId) await releaseHold(input.holdId);
    return { ok: false as const, error: "That one did not pass. Try again." };
  }

  if (result.engine === "luxor") await addSpend("luxor", result.totalMs / 1000, 0.0015);

  const verificationJson = JSON.stringify({
    attempt,
    engine: result.engine,
    sandboxId: result.sandboxId,
    snapshotId: result.snapshotId,
    bootMs: result.bootMs,
    runMs: result.runMs,
    totalMs: result.totalMs,
    checks: result.checks,
    log: result.log,
    passed: true,
    demo,
  });

  const draft = await insertDraft({
    id: draftId,
    visitorId: input.visitor.id,
    ipHash: input.visitor.ipHash,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
    title: sanitizeText(title),
    prompt,
    aesthetic: storedAesthetic,
    handle: authorName,
    dedication,
    html,
    verificationJson,
    previewPng: result.preview ? result.preview.toString("base64") : null,
  });

  if (input.holdId) await releaseHold(input.holdId);
  await logEvent("preview_created", draftId, { aesthetic: aesthetic.id, demo, engine: result.engine });
  const viewer = await claimsForViewer(input.visitor.ipHash, input.visitor.id);
  emit({ stage: "Preview ready" });
  return { ok: true as const, draft, viewer };
}
