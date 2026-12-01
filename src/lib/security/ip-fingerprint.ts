import "server-only";

import { createHmac } from "node:crypto";

/**
 * Produces a stable, keyed fingerprint for rate limiting.
 * The raw address exists only in request memory and is never returned, logged,
 * or supplied as a database key. The HMAC key must be server-only and stable
 * across production instances.
 */
export function getRequestIpFingerprint(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const real = request.headers.get("x-real-ip");
  const rawAddress = (forwarded?.split(",")[0]?.trim() || real?.trim() || "").slice(0, 128);

  if (!rawAddress) return "ip:unknown";

  const secret =
    process.env.CREDI_RATE_LIMIT_HMAC_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!secret) {
    throw new Error("CREDI_RATE_LIMIT_HMAC_SECRET or a Supabase server secret is required for IP-based rate limiting");
  }

  const digest = createHmac("sha256", secret).update(rawAddress, "utf8").digest("hex");
  return `ip:hmac-sha256:v1:${digest}`;
}
