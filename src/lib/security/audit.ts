import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export type AuditAction =
  | "order.created"
  | "order.cancelled"
  | "payment.created"
  | "payment.confirmed"
  | "payment.failed"
  | "payment.webhook"
  | "affiliate.clicked"
  | "auth.login"
  | "auth.logout"
  | "security.rate_limited";

export interface AuditEvent {
  action: AuditAction;
  userId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Server-only audit writer. Uses the privileged client because audit_logs
 * deliberately denies direct client writes. Column names match 016_audit.sql.
 * Raw IP addresses are intentionally not accepted by this contract.
 */
export async function writeAuditEvent(event: AuditEvent): Promise<void> {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("audit_logs").insert({
      actor_user_id: event.userId ?? null,
      action: event.action,
      resource_type: event.entityType ?? null,
      resource_id: event.entityId ?? null,
      metadata: event.metadata ?? {},
      success: true,
    });

    if (error) {
      console.error("[audit] Failed to write audit event:", error);
    }
  } catch (error) {
    console.error("[audit] Unexpected error:", error);
  }
}
