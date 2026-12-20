import type { SizeChecks, VerifyEngine } from "../types";

export type VerifyJob = {
  id: string;
  html: string;
  gridW: number;
  gridH: number;
  modalW: number;
  modalH: number;
};

export type VerifyResult = {
  engine: VerifyEngine;
  sandboxId: string | null;
  snapshotId: string | null;
  bootMs: number;
  runMs: number;
  totalMs: number;
  passed: boolean;
  checks: SizeChecks | Record<string, unknown>;
  log: string;
  preview: Buffer | null;
  luxorError?: string;
};
