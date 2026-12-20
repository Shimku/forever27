import { randomBytes } from "node:crypto";

export function nid(len = 10) {
  return randomBytes(16).toString("base64url").replace(/[^a-zA-Z0-9]/g, "").slice(0, len);
}

export function visitorId() {
  return randomBytes(16).toString("hex");
}
