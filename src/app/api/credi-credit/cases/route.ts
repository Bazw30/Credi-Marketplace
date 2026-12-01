import { NextResponse } from "next/server";

import { creditRequestSchema } from "@/lib/credi-credit/contract";
import { isSameOrigin } from "@/lib/security/csrf";
import { distributedRateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const CASE_FIELDS = "id,store_id,request_type,requested_amount,currency,country,status,review_required,created_at,updated_at";

function json(data: unknown, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, { status, headers: { ...NO_STORE, ...headers } });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ success: false, code: "UNAUTHENTICATED" }, 401);

  const { data, error } = await supabase.from("credi_credit_cases")
    .select(CASE_FIELDS).eq("applicant_user_id", user.id)
    .order("created_at", { ascending: false }).limit(50);

  if (error) return json({ success: false, code: "CREDIT_CASES_UNAVAILABLE" }, 503);
  return json({ success: true, data: data ?? [] });
}

export async function POST(request: Request) {
  const originPresent = Boolean(request.headers.get("origin") || request.headers.get("referer"));
  if (!originPresent || !isSameOrigin(request)) {
    return json({ success: false, code: "CSRF_VALIDATION_FAILED" }, 403);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 8192) {
    return json({ success: false, code: "REQUEST_TOO_LARGE" }, 413);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ success: false, code: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!isUuid(idempotencyKey)) return json({ success: false, code: "IDEMPOTENCY_KEY_REQUIRED" }, 400);

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ success: false, code: "UNAUTHENTICATED" }, 401);

  let rateLimit;
  try {
    rateLimit = await distributedRateLimit(
      supabase,
      `credi-credit:intake:${user.id}`,
      { limit: 5, windowMs: 60 * 60 * 1000 },
    );
  } catch {
    return json({ success: false, code: "RATE_LIMIT_SERVICE_UNAVAILABLE" }, 503);
  }

  if (!rateLimit.success) {
    return json(
      { success: false, code: "RATE_LIMITED" },
      429,
      { "Retry-After": String(Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))) },
    );
  }

  const rawBody = await request.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).byteLength > 8192) {
    return json({ success: false, code: "REQUEST_TOO_LARGE" }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ success: false, code: "INVALID_JSON" }, 400);
  }

  const parsed = creditRequestSchema.safeParse(body);
  if (!parsed.success) return json({ success: false, code: "INVALID_CREDIT_REQUEST" }, 400);
  const input = parsed.data;

  const { data: existing, error: existingError } = await supabase.from("credi_credit_cases")
    .select(CASE_FIELDS).eq("applicant_user_id", user.id)
    .eq("idempotency_key", idempotencyKey).maybeSingle();

  if (existingError) return json({ success: false, code: "CREDIT_CASE_LOOKUP_FAILED" }, 503);
  if (existing) return json({ success: true, data: existing, idempotent_replay: true });

  const { data: store, error: storeError } = await supabase.from("stores")
    .select("id").eq("id", input.storeId).eq("vendor_id", user.id)
    .eq("is_active", true).eq("is_verified", true).maybeSingle();

  if (storeError || !store) return json({ success: false, code: "VERIFIED_ACTIVE_BUSINESS_REQUIRED" }, 403);

  // The service-role client is used only after authenticated ownership and validation checks.
  // This prevents clients from bypassing the route's rate limit and consent contract with direct INSERT.
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return json({ success: false, code: "CREDIT_CASE_SERVICE_UNAVAILABLE" }, 503);
  }

  const { data: created, error: insertError } = await admin.from("credi_credit_cases").insert({
    store_id: store.id,
    applicant_user_id: user.id,
    request_type: input.requestType,
    requested_amount: input.requestedAmount,
    currency: input.currency,
    country: input.country,
    consent_version: input.consentVersion,
    consented_at: new Date().toISOString(),
    idempotency_key: idempotencyKey,
    status: "submitted",
    review_required: true,
  }).select(CASE_FIELDS).single();

  if (insertError || !created) {
    if (insertError?.code === "23505") {
      const { data: replay } = await supabase.from("credi_credit_cases")
        .select(CASE_FIELDS).eq("applicant_user_id", user.id)
        .eq("idempotency_key", idempotencyKey).maybeSingle();
      if (replay) return json({ success: true, data: replay, idempotent_replay: true });
    }
    return json({ success: false, code: "CREDIT_CASE_CREATE_FAILED" }, 500);
  }

  return json({
    success: true,
    data: created,
    notice: "Solicitud recibida para revisión humana. No es una aprobación, oferta ni decisión crediticia.",
    automated_credit_decision: false,
  }, 201);
}
