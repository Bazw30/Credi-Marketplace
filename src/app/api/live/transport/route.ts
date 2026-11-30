import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireApiAccountAccess } from "@/lib/auth/api-account-access";
import { isSameOrigin } from "@/lib/security/csrf";
import { distributedRateLimit } from "@/lib/security/rate-limit";
import { getRequestIp } from "@/lib/security/auth";
import {
  createLiveKitAccessToken,
  createOrFindObsWhipIngress,
  liveKitServerUrl,
} from "@/lib/livekit/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  roomId: z.string().uuid(),
  mode: z.enum(["mobile", "desktop", "viewer", "obs", "obs-rotate"]),
});

const responseError = (error: string, status: number, code: string) =>
  NextResponse.json(
    { success: false, error, code },
    { status, headers: { "Cache-Control": "no-store" } },
  );

const liveKitRoomName = (roomId: string) => `credi-live-${roomId}`;

export async function POST(request: Request) {
  // Browser requests must be same-origin and use the HttpOnly Supabase session.
  // Native iOS/Android/Electron clients authenticate with their Supabase access token.
  const authorization = request.headers.get("authorization");
  const bearerMatch = authorization?.match(/^Bearer\\s+(.+)$/i) ?? null;
  const nativeBearer = bearerMatch?.[1]?.trim() ?? null;

  if (!nativeBearer && !isSameOrigin(request)) {
    return responseError("Origen no autorizado.", 403, "CSRF_VALIDATION_FAILED");
  }

  const supabase = nativeBearer ? createAdminClient() : await createClient();
  const { data: auth, error: authError } = nativeBearer
    ? await supabase.auth.getUser(nativeBearer)
    : await supabase.auth.getUser();
  if (authError) return responseError("No fue posible verificar la sesión.", 401, "AUTHENTICATION_ERROR");
  if (!auth.user) return responseError("Debes iniciar sesión.", 401, "UNAUTHENTICATED");

  const access = await requireApiAccountAccess(supabase, auth.user.id);
  if (!access.ok) return responseError("La cuenta no cumple los requisitos de seguridad.", access.status, access.code);

  const limit = await distributedRateLimit(
    supabase,
    `live-transport:${auth.user.id}:${getRequestIp(request)}`,
    { limit: 12, windowMs: 60_000 },
  );
  if (!limit.success) return responseError("Demasiadas solicitudes de transporte. Inténtalo más tarde.", 429, "RATE_LIMITED");

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return responseError("La configuración del transporte no es válida.", 400, "INVALID_LIVE_TRANSPORT");

  const { roomId, mode } = parsed.data;
  const roomQuery = supabase
    .from("chat_live_rooms")
    .select("id,title,status,host_user_id,metadata,stream_provider")
    .eq("id", roomId);

  const { data: room, error: roomError } = mode === "viewer"
    ? await roomQuery.maybeSingle()
    : await roomQuery.eq("host_user_id", auth.user.id).maybeSingle();

  if (roomError || !room) return responseError("Sala LIVE no encontrada o sin acceso.", 404, "LIVE_ROOM_NOT_FOUND");
  if (mode === "viewer" && room.status !== "live") {
    return responseError("La transmisión todavía no está activa.", 409, "LIVE_SOURCE_NOT_ACTIVE");
  }
  if (mode !== "viewer" && ["ended", "cancelled"].includes(room.status)) {
    return responseError("La sesión LIVE ya finalizó.", 409, "LIVE_ROOM_CLOSED");
  }

  const roomName = liveKitRoomName(room.id);
  const metadata = room.metadata && typeof room.metadata === "object"
    ? room.metadata as Record<string, unknown>
    : {};

  try {
    if (mode === "obs" || mode === "obs-rotate") {
      const ingress = await createOrFindObsWhipIngress({
        roomId: room.id,
        roomName,
        roomTitle: room.title,
        ownerId: auth.user.id,
        existingIngressId: typeof metadata.livekit_ingress_id === "string" ? metadata.livekit_ingress_id : undefined,
      }, { rotate: mode === "obs-rotate" });

      const nextMetadata = {
        ...metadata,
        livekit_room_name: roomName,
        livekit_ingress_id: ingress.ingressId,
        livekit_ingress_identity: ingress.participantIdentity,
        livekit_transport: "obs-whip",
        livekit_transport_updated_at: new Date().toISOString(),
      };
      const { error: updateError } = await supabase
        .from("chat_live_rooms")
        .update({ metadata: nextMetadata, stream_provider: "livekit" })
        .eq("id", room.id)
        .eq("host_user_id", auth.user.id);

      if (updateError) return responseError("El ingreso WHIP se creó, pero no pudo vincularse a la sala.", 500, "LIVEKIT_INGRESS_LINK_FAILED");

      return NextResponse.json(
        {
          success: true,
          mode,
          roomName,
          ingressId: ingress.ingressId,
          url: ingress.url,
          streamKey: ingress.streamKey,
          transcoding: true,
          simulcast: "LiveKit Ingress genera las capas al habilitar transcoding.",
        },
        { status: mode === "obs-rotate" ? 200 : 201, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (mode === "viewer") {
      if (room.stream_provider !== "livekit" || metadata.livekit_room_name !== roomName) {
        return responseError("Esta sala no utiliza el transporte LiveKit.", 409, "LIVEKIT_VIEWER_UNAVAILABLE");
      }
      const token = await createLiveKitAccessToken({
        roomName,
        identity: `credi-viewer-${auth.user.id}-${crypto.randomUUID()}`,
        displayName: "Credi LIVE Viewer",
        canPublish: false,
        canSubscribe: true,
        ttl: "45m",
      });
      return NextResponse.json(
        { success: true, mode, roomName, serverUrl: liveKitServerUrl(), token },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const identity = `credi-host-${auth.user.id}`;
    const token = await createLiveKitAccessToken({
      roomName,
      identity,
      displayName: "Credi LIVE Host",
      canPublish: true,
      canSubscribe: true,
      ttl: "4h",
    });

    const nextMetadata = {
      ...metadata,
      livekit_room_name: roomName,
      livekit_host_identity: identity,
      livekit_transport: mode === "mobile" ? "mobile-webrtc" : "desktop-webrtc",
      livekit_transport_updated_at: new Date().toISOString(),
    };
    const { error: updateError } = await supabase
      .from("chat_live_rooms")
      .update({ metadata: nextMetadata, stream_provider: "livekit" })
      .eq("id", room.id)
      .eq("host_user_id", auth.user.id);

    if (updateError) return responseError("No fue posible vincular el publicador LiveKit a la sala.", 500, "LIVEKIT_PUBLISHER_LINK_FAILED");

    return NextResponse.json(
      {
        success: true,
        mode,
        roomName,
        serverUrl: liveKitServerUrl(),
        token,
        tokenTtl: mode === "mobile" ? "4h" : "4h",
        transport: {
          congestionControl: "WebRTC/TWCC negociado por LiveKit",
          simulcast: true,
          iceRestart: "recuperación automática del SDK al cambiar la red",
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : "UNKNOWN";
    if (reason.startsWith("LIVEKIT_")) {
      return responseError("El transporte LiveKit no está disponible o no está configurado correctamente.", 503, reason);
    }
    console.error("[credi-live-transport] operation failed", reason);
    return responseError("No fue posible preparar el transporte LiveKit.", 502, "LIVEKIT_TRANSPORT_ERROR");
  }
}
