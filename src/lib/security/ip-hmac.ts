import { createHmac } from "node:crypto";

/** Keyed, deterministic pseudonym for rate-limit keys; never use an unkeyed IP hash. */
export function createIpRateLimitFingerprint(rawAddress: string, secret: string): string {
  if (!secret || secret.trim().length < 32) {
    throw new Error("Rate-limit HMAC secret must contain at least 32 characters");
  }

  return `ip:hmac-sha256:v1:${createHmac("sha256", secret).update(rawAddress, "utf8").digest("hex")}`;
}
