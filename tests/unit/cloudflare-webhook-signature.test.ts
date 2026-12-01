import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { verifyCloudflareStreamWebhookSignature } from "@/lib/cloudflare/webhook-signature";

describe("Cloudflare Stream webhook signature", () => {
  const secret = "credi-cloudflare-test-webhook-secret";
  const timestamp = 1_798_000_000;
  const nowMs = timestamp * 1000;
  const rawBody = JSON.stringify({
    data: {
      input_id: "live-input-test-001",
      event_type: "live_input.connected",
      updated_at: "2026-12-01T19:00:00.000Z",
    },
  });
  const signature = createHmac("sha256", secret)
    .update(timestamp + "." + rawBody, "utf8")
    .digest("hex");

  it("accepts a valid signature over the exact raw body", () => {
    expect(
      verifyCloudflareStreamWebhookSignature(
        rawBody,
        `time=${timestamp},sig1=${signature}`,
        secret,
        nowMs,
      ),
    ).toBe(true);
  });

  it("rejects a modified body", () => {
    expect(
      verifyCloudflareStreamWebhookSignature(
        rawBody + " ",
        `time=${timestamp},sig1=${signature}`,
        secret,
        nowMs,
      ),
    ).toBe(false);
  });

  it("rejects a missing signature or secret", () => {
    expect(verifyCloudflareStreamWebhookSignature(rawBody, null, secret, nowMs)).toBe(false);
    expect(verifyCloudflareStreamWebhookSignature(rawBody, `time=${timestamp},sig1=${signature}`, undefined, nowMs)).toBe(false);
  });

  it("rejects malformed, truncated and expired signatures", () => {
    expect(verifyCloudflareStreamWebhookSignature(rawBody, "bad", secret, nowMs)).toBe(false);
    expect(verifyCloudflareStreamWebhookSignature(rawBody, `time=${timestamp},sig1=abcd`, secret, nowMs)).toBe(false);
    expect(
      verifyCloudflareStreamWebhookSignature(
        rawBody,
        `time=${timestamp - 301},sig1=${signature}`,
        secret,
        nowMs,
      ),
    ).toBe(false);
  });
});
