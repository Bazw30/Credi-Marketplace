import { NextResponse } from "next/server";

import { POST as canonicalCheckout } from "@/app/api/checkout/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BODY_BYTES = 16_384;

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { success: false, error: "Content-Type debe ser application/json.", code: "UNSUPPORTED_MEDIA_TYPE" },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.text().catch(() => "");
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "La solicitud es demasiado grande.", code: "PAYLOAD_TOO_LARGE" },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("INVALID_JSON_OBJECT");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: "JSON de checkout inválido.", code: "INVALID_JSON" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (typeof body.order_id !== "string" || !body.order_id.trim()) {
    return NextResponse.json(
      { success: false, error: "Se requiere order_id.", code: "ORDER_REQUIRED" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Backward-compatible route alias. All financial authorization, amount
  // calculation, Stripe idempotency and webhook correlation live in /api/checkout.
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);

  return canonicalCheckout(new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      order_id: body.order_id,
      payment_method: "stripe",
      region: typeof body.region === "string" ? body.region : "GLOBAL",
    }),
  }));
}
