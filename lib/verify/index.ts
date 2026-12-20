import { verifyLocal } from "./local";
import { luxorConfigured, verifyInLuxor } from "./luxor";
import type { VerifyJob, VerifyResult } from "./types";

export async function verifyWidget(job: VerifyJob): Promise<VerifyResult> {
  if (luxorConfigured()) {
    try {
      return await verifyInLuxor(job);
    } catch (err) {
      const local = await verifyLocal(job);
      local.luxorError = err instanceof Error ? err.message : String(err);
      local.log = `Luxor error, fell back to local preflight: ${local.luxorError}\n${local.log}`.slice(0, 8000);
      return local;
    }
  }
  return verifyLocal(job);
}

export { luxorConfigured };
