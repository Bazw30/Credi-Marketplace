import { describe, expect, it } from "vitest";

import {
  CREDIT_CONSENT_VERSION,
  creditRequestSchema,
} from "@/lib/credi-credit/contract";

const validRequest = {
  storeId: "123e4567-e89b-42d3-a456-426614174000",
  requestType: "working_capital",
  requestedAmount: "2500.00",
  currency: "EUR",
  country: "NL",
  consentConfirmed: true,
  consentVersion: CREDIT_CONSENT_VERSION,
};

describe("Credi Credit business request contract", () => {
  it("accepts a minimal business request with explicit contact consent", () => {
    expect(creditRequestSchema.safeParse(validRequest).success).toBe(true);
  });

  it("rejects a zero or malformed amount", () => {
    expect(creditRequestSchema.safeParse({ ...validRequest, requestedAmount: "0" }).success).toBe(false);
    expect(creditRequestSchema.safeParse({ ...validRequest, requestedAmount: "2,500.00" }).success).toBe(false);
  });

  it("rejects a request without contact consent", () => {
    expect(creditRequestSchema.safeParse({ ...validRequest, consentConfirmed: false }).success).toBe(false);
  });

  it("rejects undocumented fields such as automated credit scores", () => {
    expect(creditRequestSchema.safeParse({ ...validRequest, creditScore: 820 }).success).toBe(false);
    expect(creditRequestSchema.safeParse({ ...validRequest, automatedDecision: "approved" }).success).toBe(false);
  });

  it("rejects unsupported request types and malformed jurisdictions", () => {
    expect(creditRequestSchema.safeParse({ ...validRequest, requestType: "personal_loan" }).success).toBe(false);
    expect(creditRequestSchema.safeParse({ ...validRequest, country: "NLD" }).success).toBe(false);
  });
});
