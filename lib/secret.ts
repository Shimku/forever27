import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

let cached: string | null = null;

function onVercel() {
  return Boolean(process.env.VERCEL);
}

export function cookieSecret() {
  if (cached) return cached;
  if (process.env.COOKIE_SECRET && process.env.COOKIE_SECRET.length >= 16) {
    cached = process.env.COOKIE_SECRET;
    return cached;
  }
  if (onVercel() || process.env.NODE_ENV === "production") {
    throw new Error("COOKIE_SECRET must be set to at least 16 characters in production.");
  }
  const dir = path.join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "cookie-secret");
  if (existsSync(file)) {
    cached = readFileSync(file, "utf8").trim();
    return cached;
  }
  cached = randomBytes(32).toString("hex");
  writeFileSync(file, cached, { mode: 0o600 });
  return cached;
}

export function hmac(value: string) {
  return createHmac("sha256", cookieSecret()).update(value).digest("hex");
}

export function sign(value: string) {
  return `${value}.${hmac(value)}`;
}

export function unsign(signed: string | undefined | null) {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = signed.slice(0, i);
  const sig = signed.slice(i + 1);
  const expected = hmac(value);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!timingSafeEqual(a, b)) return null;
  return value;
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
