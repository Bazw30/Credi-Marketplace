import { POST as canonicalBillingWebhook } from "@/app/api/billing/webhook/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Backward-compatible Stripe webhook alias.
 *
 * Billing webhook owns Stripe signature verification, provider_event_id
 * idempotency, subscription lifecycle and order settlement. Keeping one
 * processor prevents /api/payments/webhook and /api/billing/webhook from
 * processing the same Stripe event in separate stores.
 */
export async function POST(request: Request) {
  return canonicalBillingWebhook(request);
}
