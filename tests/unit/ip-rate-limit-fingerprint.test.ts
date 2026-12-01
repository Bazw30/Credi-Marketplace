import { describe, expect, it } from "vitest";

import { createIpRateLimitFingerprint } from "@/lib/security/ip-hmac";

describe("IP rate-limit fingerprint", () => {
  const address = "203.0.113.42";
  const secret = "a".repeat(64);

  it("uses a keyed digest and never returns the raw address", () => {
    const result = createIpRateLimitFingerprint(address, secret);
    expect(result).toMatch(/^ip:hmac-sha256:v1:[a-f0-9]{64}$/);
    expect(result).not.toContain(address);
  });

  it("is deterministic for a stable secret across application instances", () => {
    expect(createIpRateLimitFingerprint(address, secret))
      .toBe(createIpRateLimitFingerprint(address, secret));
  });

  it("changes when the server secret changes", () => {
    expect(createIpRateLimitFingerprint(address, secret))
      .not.toBe(createIpRateLimitFingerprint(address, "b".repeat(64)));
  });

  it("rejects weak or missing HMAC secrets", () => {
    expect(() => createIpRateLimitFingerprint(address, "")).toThrow();
    expect(() => createIpRateLimitFingerprint(address, "short")).toThrow();
  });
});
