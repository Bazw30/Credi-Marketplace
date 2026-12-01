import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { listInputVideos } from "@/lib/cloudflare/stream";
import { verifyCloudflareStreamWebhookSignature } from "@/lib/cloudflare/webhook-signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_WEBHOOK_BYTES = 256 * 1024;
const STALE_PROCESSING_MS = 10 * 60 * 1000;

type CloudflareLiveWebhook = {
  id?: string;
  data?: {
    input_id?: string;
    event_type?: string;
    updated_at?: string;
    live_input_errored?: {
      error?: { code?: string; message?: string };
    };
  };
};

function json(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function isIsoDate(value: string | undefined): value is string {
  return Boolean(value && Number.isFinite(new Date(value).getTime()));
}

async function ignoreWebhook(
  admin: ReturnType<typeof createAdminClient>,
  webhookId: string,
  reason: string,
) {
  await admin.from("webhook_events").update({
    status: "ignored",
    processed_at: new Date().toISOString(),
    error_message: reason.slice(0, 500),
  }).eq("id", webhookId).eq("status", "processing");
}

export async function POST(request: Request) {
  const secret = process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET;
  if (!secret) {
    return json({ success: false, code: "CLOUDFLARE_WEBHOOK_NOT_CONFIGURED" }, 503);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ success: false, code: "UNSUPPORTED_MEDIA_TYPE" }, 415);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BYTES) {
    return json({ success: false, code: "WEBHOOK_TOO_LARGE" }, 413);
  }

  const rawBody = await request.text().catch(() => "");
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
    return json({ success: false, code: "WEBHOOK_TOO_LARGE" }, 413);
  }

  const signature = request.headers.get("Webhook-Signature");
  if (!verifyCloudflareStreamWebhookSignature(rawBody, signature, secret)) {
    return json({ success: false, code: "INVALID_WEBHOOK_SIGNATURE" }, 403);
  }

  let payload: CloudflareLiveWebhook;
  try {
    payload = JSON.parse(rawBody) as CloudflareLiveWebhook;
  } catch {
    return json({ success: false, code: "INVALID_WEBHOOK_JSON" }, 400);
  }

  const inputId = typeof payload.data?.input_id === "string" ? payload.data.input_id.trim() : "";
  const eventType = typeof payload.data?.event_type === "string" ? payload.data.event_type.trim() : "";
  if (!inputId || !eventType) {
    return json({ success: true, ignored: true, reason: "MISSING_INPUT_OR_EVENT_TYPE" });
  }

  const payloadHash = createHash("sha256").update(rawBody, "utf8").digest("hex");
  // Cloudflare retries the same signed body. A content digest provides a stable
  // idempotency key even when the provider payload has no explicit event ID.
  const eventId = `cloudflare-stream:${payloadHash}`;
  const admin = createAdminClient();
  const now = new Date();
  const receivedAt = now.toISOString();

  const { data: inserted, error: insertError } = await admin
    .from("webhook_events")
    .insert({
      provider: "cloudflare_stream",
      event_id: eventId,
      event_type: eventType,
      signature,
      payload_hash: payloadHash,
      payload,
      status: "processing",
      processing_attempts: 1,
      received_at: receivedAt,
    })
    .select("id")
    .maybeSingle();

  let webhookId: string | null = inserted?.id ?? null;

  if (insertError?.code === "23505") {
    const { data: existing, error: lookupError } = await admin
      .from("webhook_events")
      .select("id,status,processing_attempts,received_at,created_at")
      .eq("provider", "cloudflare_stream")
      .eq("payload_hash", payloadHash)
      .maybeSingle();

    if (lookupError || !existing) {
      return json({ success: false, code: "WEBHOOK_DUPLICATE_LOOKUP_FAILED" }, 500);
    }

    webhookId = existing.id;
    if (existing.status === "processed" || existing.status === "ignored") {
      return json({ success: true, duplicate: true, processed: existing.status === "processed" });
    }

    const previousReceivedAt = existing.received_at ?? existing.created_at;
    const ageMs = Date.now() - new Date(previousReceivedAt).getTime();

    if (existing.status === "processing" && ageMs < STALE_PROCESSING_MS) {
      return json({ success: true, duplicate: true, processing: true });
    }

    const retryUpdate = {
      status: "processing",
      processing_attempts: (existing.processing_attempts ?? 0) + 1,
      received_at: receivedAt,
      processed_at: null,
      failed_at: null,
      error_message: null,
    };

    let claimQuery = admin.from("webhook_events").update(retryUpdate).eq("id", existing.id);
    if (existing.status === "processing") {
      claimQuery = claimQuery
        .eq("status", "processing")
        .lt("received_at", new Date(Date.now() - STALE_PROCESSING_MS).toISOString());
    } else {
      claimQuery = claimQuery.in("status", ["received", "failed"]);
    }

    const { data: claimed, error: claimError } = await claimQuery.select("id").maybeSingle();
    if (claimError || !claimed) {
      return json({ success: true, duplicate: true, processing: true });
    }
  } else if (insertError || !inserted) {
    return json({ success: false, code: "WEBHOOK_RECORD_FAILED" }, 500);
  }

  if (!webhookId) {
    return json({ success: false, code: "WEBHOOK_RECORD_ID_MISSING" }, 500);
  }

  try {
    if (!["live_input.connected", "live_input.disconnected", "live_input.errored"].includes(eventType)) {
      await ignoreWebhook(admin, webhookId, "UNSUPPORTED_EVENT_TYPE");
      return json({ success: true, ignored: true, event_type: eventType });
    }

    const { data: rooms, error: roomLookupError } = await admin
      .from("chat_live_rooms")
      .select("id,metadata,status")
      .contains("metadata", { cloudflare_live_input_id: inputId })
      .limit(1);

    if (roomLookupError) throw new Error("LIVE_ROOM_LOOKUP_FAILED");
    const room = rooms?.[0];
    if (!room) {
      await ignoreWebhook(admin, webhookId, "LIVE_ROOM_NOT_FOUND");
      return json({ success: true, ignored: true });
    }

    const metadata = (
      room.metadata && typeof room.metadata === "object" ? room.metadata : {}
    ) as Record<string, unknown>;

    const eventAt = isIsoDate(payload.data?.updated_at)
      ? payload.data.updated_at
      : receivedAt;

    const nextMetadata: Record<string, unknown> = {
      ...metadata,
      cloudflare_last_event: eventType,
      cloudflare_last_event_at: eventAt,
      cloudflare_last_webhook_hash: payloadHash,
    };

    const updates: Record<string, unknown> = { metadata: nextMetadata };

    if (eventType === "live_input.connected") {
      updates.status = "live";
      updates.started_at = eventAt;
    }

    if (eventType === "live_input.disconnected") {
      updates.status = "ended";
      updates.ended_at = eventAt;
      nextMetadata.cloudflare_replay_status = "pending";

      try {
        const videos = await listInputVideos(inputId);
        const ready = videos.find((video) => video.readyToStream || video.status?.state === "ready");
        if (ready) {
          updates.replay_url = `https://videodelivery.net/${ready.uid}/manifest/video.m3u8`;
          nextMetadata.cloudflare_replay_video_id = ready.uid;
          nextMetadata.cloudflare_replay_status = "ready";
        }
      } catch {
        // Keep replay marked pending; the reconciliation path must retry it.
      }
    }

    if (eventType === "live_input.errored") {
      nextMetadata.cloudflare_last_error = payload.data?.live_input_errored?.error ?? null;
      nextMetadata.cloudflare_transport_state = "error";
    }

    const { error: updateError } = await admin
      .from("chat_live_rooms")
      .update(updates)
      .eq("id", room.id);

    if (updateError) throw new Error("LIVE_ROOM_UPDATE_FAILED");

    const { error: processedError } = await admin
      .from("webhook_events")
      .update({
        status: "processed",
        processed_at: new Date().toISOString(),
        failed_at: null,
        error_message: null,
      })
      .eq("id", webhookId)
      .eq("status", "processing");

    if (processedError) throw new Error("WEBHOOK_FINALIZE_FAILED");
    return json({ success: true, processed: true, event_type: eventType });
  } catch (error) {
    const message = error instanceof Error ? error.message : "LIVE_WEBHOOK_PROCESSING_FAILED";
    await admin.from("webhook_events").update({
      status: "failed",
      failed_at: new Date().toISOString(),
      error_message: message.slice(0, 500),
    }).eq("id", webhookId).eq("status", "processing");

    return json({ success: false, code: "LIVE_WEBHOOK_PROCESSING_FAILED" }, 500);
  }
}
