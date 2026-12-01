import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_CLOCK_SKEW_SECONDS = 300;

/** Validate Cloudflare's Webhook-Signature header against the unmodified raw body. */
export function verifyCloudflareStreamWebhookSignature(
  rawBody: string,
  header: string | null,
  secret: string | undefined,
  nowMs = Date.now(),
): boolean {
  if (!header || !secret?.trim()) return false;

  const values = new Map<string, string>();
  for (const part of header.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    values.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }

  const timestampText = values.get("time");
  const suppliedSignature = values.get("sig1");
  if (!timestampText || !/^[0-9]{1,12}$/.test(timestampText)) return false;
  if (!suppliedSignature || !/^[a-f0-9]{64}$/i.test(suppliedSignature)) return false;

  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowMs / 1000 - timestamp) > MAX_CLOCK_SKEW_SECONDS) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(timestampText + "." + rawBody, "utf8")
    .digest();

  const supplied = Buffer.from(suppliedSignature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
