import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyLiveKitWebhook } from "@/lib/livekit/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ignored = () => NextResponse.json({ success: true, ignored: true });

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 1_000_000) {
    return NextResponse.json({ success: false, error: "Webhook demasiado grande." }, { status: 413 });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1_000_000) {
    return NextResponse.json({ success: false, error: "Webhook demasiado grande." }, { status: 413 });
  }

  let event;
  try {
    event = await verifyLiveKitWebhook(rawBody, request.headers.get("authorization"));
  } catch {
    console.warn("[credi-livekit-webhook] rejected: invalid signature");
    return NextResponse.json({ success: false, error: "Firma LiveKit inválida." }, { status: 401 });
  }

  const eventType = typeof event.event === "string" ? event.event : "unknown";
  const eventId = typeof event.id === "string" ? event.id : null;
  const roomName = event.room?.name;
  const ingressId = event.ingressInfo?.ingressId;
  const egressId = event.egressInfo?.egressId;
  const participantIdentity = event.participant?.identity;
  const roomId = roomName?.startsWith("credi-live-") ? roomName.slice("credi-live-".length) : null;

  const supabase = createAdminClient();
  const roomQuery = supabase
    .from("chat_live_rooms")
    .select("id,status,started_at,metadata")
    .limit(1);

  const { data: room, error: readError } = roomId
    ? await roomQuery.eq("id", roomId).maybeSingle()
    : ingressId
      ? await roomQuery.contains("metadata", { livekit_ingress_id: ingressId }).maybeSingle()
      : egressId
        ? await roomQuery.contains("metadata", { livekit_egress_id: egressId }).maybeSingle()
        : { data: null, error: null };

  if (readError) {
    console.error("[credi-livekit-webhook] room lookup failed", { eventType, eventId });
    return NextResponse.json({ success: false, error: "No fue posible localizar la sala." }, { status: 500 });
  }
  if (!room) {
    console.info("[credi-livekit-webhook] verified event without matching Credi room", {
      eventType,
      eventId,
      hasRoom: Boolean(roomName),
      hasIngress: Boolean(ingressId),
      hasEgress: Boolean(egressId),
    });
    return ignored();
  }

  const metadata = room.metadata && typeof room.metadata === "object"
    ? room.metadata as Record<string, unknown>
    : {};
  const recentEventIds = Array.isArray(metadata.livekit_recent_event_ids)
    ? metadata.livekit_recent_event_ids.filter((value): value is string => typeof value === "string")
    : [];
  if (eventId && recentEventIds.includes(eventId)) {
    console.info("[credi-livekit-webhook] duplicate delivery acknowledged", { eventType, eventId, roomId: room.id });
    return NextResponse.json({ success: true, duplicate: true });
  }
  const expectedRoomName = `credi-live-${room.id}`;
  if (metadata.livekit_room_name !== expectedRoomName) return ignored();
  if (roomName && roomName !== expectedRoomName) return ignored();

  // Late deliveries must never resurrect an explicitly closed session.
  if ((room.status === "ended" || room.status === "cancelled") && eventType !== "room_finished") {
    return ignored();
  }
  const isExpectedIngress = typeof metadata.livekit_ingress_id === "string"
    && metadata.livekit_ingress_id === ingressId;
  const isExpectedHost = typeof metadata.livekit_host_identity === "string"
    && metadata.livekit_host_identity === participantIdentity;

  const receivedAt = new Date().toISOString();
  const nextMetadata: Record<string, unknown> = {
    ...metadata,
    livekit_last_event: eventType,
    livekit_last_event_id: eventId,
    livekit_last_event_at: receivedAt,
    livekit_recent_event_ids: eventId ? [...recentEventIds, eventId].slice(-50) : recentEventIds,
  };

  if (eventType === "room_started") {
    nextMetadata.livekit_room_state = "started";
  } else if (eventType === "room_finished") {
    nextMetadata.livekit_room_state = "finished";
  }

  if (eventType === "participant_joined") {
    nextMetadata.livekit_last_participant_event = "joined";
    nextMetadata.livekit_last_participant_event_at = receivedAt;
  } else if (eventType === "participant_left") {
    nextMetadata.livekit_last_participant_event = "left";
    nextMetadata.livekit_last_participant_event_at = receivedAt;
  } else if (eventType === "participant_connection_aborted") {
    nextMetadata.livekit_last_participant_event = "connection_aborted";
    nextMetadata.livekit_last_participant_event_at = receivedAt;
  }

  if (eventType === "egress_started") {
    nextMetadata.livekit_egress_state = "recording";
  } else if (eventType === "egress_updated") {
    nextMetadata.livekit_egress_state = "updating";
  } else if (eventType === "egress_ended") {
    nextMetadata.livekit_egress_state = "ended";
    nextMetadata.livekit_egress_ended_at = receivedAt;
  }

  if ((eventType === "ingress_started" && isExpectedIngress) || (eventType === "track_published" && isExpectedHost)) {
    nextMetadata.livekit_transport_state = "publishing";
  }

  const updates: Record<string, unknown> = { metadata: nextMetadata };

  if ((eventType === "ingress_started" && isExpectedIngress) || (eventType === "track_published" && isExpectedHost)) {
    updates.status = "live";
    if (!room.started_at) updates.started_at = new Date().toISOString();
    nextMetadata.livekit_transport_state = "publishing";
  } else if (
    (eventType === "ingress_ended" && isExpectedIngress) ||
    ((eventType === "participant_left" || eventType === "participant_connection_aborted") && isExpectedHost)
  ) {
    // A source can reconnect after a short network interruption. Keep the session
    // recoverable; only room_finished (or the host's explicit End action) closes it.
    if (room.status === "live") updates.status = "scheduled";
    nextMetadata.livekit_transport_state = "awaiting-source";
  } else if (eventType === "room_finished") {
    updates.status = "ended";
    updates.ended_at = receivedAt;
    nextMetadata.livekit_transport_state = "ended";
  }

  const { error: updateError } = await supabase
    .from("chat_live_rooms")
    .update(updates)
    .eq("id", room.id);

  if (updateError) {
    console.error("[credi-livekit-webhook] room update failed", { eventType, eventId, roomId: room.id });
    return NextResponse.json({ success: false, error: "No fue posible sincronizar el estado LIVE." }, { status: 500 });
  }

  console.info("[credi-livekit-webhook] accepted", { eventType, eventId, roomId: room.id });
  return NextResponse.json({ success: true, event: eventType });
}
