import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyLiveKitWebhook } from "@/lib/livekit/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ignored = () => NextResponse.json({ success: true, ignored: true });

export async function POST(request: Request) {
  const rawBody = await request.text();
  let event;
  try {
    event = await verifyLiveKitWebhook(rawBody, request.headers.get("authorization"));
  } catch {
    return NextResponse.json({ success: false, error: "Firma LiveKit inválida." }, { status: 401 });
  }

  const roomName = event.room?.name;
  const ingressId = event.ingressInfo?.ingressId;
  const participantIdentity = event.participant?.identity;
  let roomId = roomName?.startsWith("credi-live-") ? roomName.slice("credi-live-".length) : null;

  const supabase = createAdminClient();
  let query = supabase
    .from("chat_live_rooms")
    .select("id,status,started_at,metadata")
    .limit(1);

  if (roomId) {
    query = query.eq("id", roomId);
  } else if (ingressId) {
    query = query.contains("metadata", { livekit_ingress_id: ingressId });
  } else {
    return ignored();
  }

  const { data: rooms, error: readError } = await query;
  if (readError) return NextResponse.json({ success: false, error: "No fue posible localizar la sala." }, { status: 500 });
  const room = rooms?.[0];
  if (!room) return ignored();

  const metadata = room.metadata && typeof room.metadata === "object"
    ? room.metadata as Record<string, unknown>
    : {};
  const expectedRoomName = `credi-live-${room.id}`;
  if (metadata.livekit_room_name !== expectedRoomName) return ignored();
  if (roomName && roomName !== expectedRoomName) return ignored();

  const eventType = event.event;
  const isExpectedIngress = typeof metadata.livekit_ingress_id === "string"
    && metadata.livekit_ingress_id === ingressId;
  const isExpectedHost = typeof metadata.livekit_host_identity === "string"
    && metadata.livekit_host_identity === participantIdentity;

  const updates: Record<string, unknown> = {
    metadata: {
      ...metadata,
      livekit_last_event: eventType,
      livekit_last_event_at: new Date().toISOString(),
    },
  };

  if ((eventType === "ingress_started" && isExpectedIngress) || (eventType === "track_published" && isExpectedHost)) {
    updates.status = "live";
    if (!room.started_at) updates.started_at = new Date().toISOString();
  } else if ((eventType === "ingress_ended" && isExpectedIngress) || eventType === "room_finished") {
    updates.status = "ended";
    updates.ended_at = new Date().toISOString();
  }

  const { error: updateError } = await supabase
    .from("chat_live_rooms")
    .update(updates)
    .eq("id", room.id);

  if (updateError) return NextResponse.json({ success: false, error: "No fue posible sincronizar el estado LIVE." }, { status: 500 });
  return NextResponse.json({ success: true });
}
