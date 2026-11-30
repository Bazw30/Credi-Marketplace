import "server-only";

import { IngressClient, AccessToken, RoomServiceClient, WebhookReceiver } from "livekit-server-sdk";
import { IngressInput } from "@livekit/protocol";

type LiveKitConfig = {
  serverUrl: string;
  apiHost: string;
  apiKey: string;
  apiSecret: string;
};

function getConfig(): LiveKitConfig {
  const rawUrl = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!rawUrl || !apiKey || !apiSecret) {
    throw new Error("LIVEKIT_NOT_CONFIGURED");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("LIVEKIT_URL_INVALID");
  }

  if (parsed.protocol !== "wss:" && parsed.protocol !== "ws:" && parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("LIVEKIT_URL_INVALID");
  }
  if (process.env.NODE_ENV === "production" && (parsed.protocol === "ws:" || parsed.protocol === "http:")) {
    throw new Error("LIVEKIT_TLS_REQUIRED");
  }
  if (parsed.username || parsed.password) {
    throw new Error("LIVEKIT_URL_INVALID");
  }

  const serverUrl = parsed.toString().replace(/\/$/, "");
  const apiHost = new URL(serverUrl);
  apiHost.protocol = apiHost.protocol === "wss:" ? "https:" : apiHost.protocol === "ws:" ? "http:" : apiHost.protocol;

  return { serverUrl, apiHost: apiHost.toString().replace(/\/$/, ""), apiKey, apiSecret };
}

export function liveKitServerUrl(): string {
  return getConfig().serverUrl;
}

export async function createLiveKitAccessToken(input: {
  roomName: string;
  identity: string;
  displayName: string;
  canPublish: boolean;
  canSubscribe: boolean;
  ttl?: string;
}): Promise<string> {
  const { apiKey, apiSecret } = getConfig();
  const accessToken = new AccessToken(apiKey, apiSecret, {
    identity: input.identity,
    name: input.displayName,
    ttl: input.ttl ?? "2h",
  });

  accessToken.addGrant({
    roomJoin: true,
    room: input.roomName,
    canPublish: input.canPublish,
    canSubscribe: input.canSubscribe,
    canPublishData: input.canPublish,
  });

  return accessToken.toJwt();
}

export async function createOrFindObsWhipIngress(
  input: {
    roomId: string;
    roomName: string;
    roomTitle: string;
    ownerId: string;
    existingIngressId?: string;
  },
  options: { rotate?: boolean } = {},
): Promise<{ ingressId: string; participantIdentity: string; url: string; streamKey: string }> {
  const { apiHost, apiKey, apiSecret } = getConfig();
  const client = new IngressClient(apiHost, apiKey, apiSecret);
  const baseIdentity = `credi-obs-${input.roomId}`;
  const existingItems = await client.listIngress({ roomName: input.roomName });
  const existing =
    (input.existingIngressId
      ? existingItems.find((item) => item.ingressId === input.existingIngressId)
      : undefined) ??
    existingItems.find((item) => item.participantIdentity === baseIdentity);

  let ingress = existing;
  let participantIdentity = existing?.participantIdentity || baseIdentity;

  if (options.rotate) {
    // Provision first, then invalidate the old key. Roll back the new endpoint
    // if the old endpoint cannot be removed, avoiding a half-rotated state.
    participantIdentity = `${baseIdentity}-${crypto.randomUUID().slice(0, 8)}`;
    const nextIngress = await client.createIngress(IngressInput.WHIP_INPUT, {
      name: `Credi LIVE OBS · ${input.roomTitle.slice(0, 80)}`,
      roomName: input.roomName,
      participantIdentity,
      participantName: "Credi LIVE · OBS",
      participantMetadata: JSON.stringify({
        module: "CREDI-LIVE",
        roomId: input.roomId,
        ownerId: input.ownerId,
        source: "obs-whip",
      }),
      enableTranscoding: true,
    });

    if (existing?.ingressId) {
      try {
        await client.deleteIngress(existing.ingressId);
      } catch (error) {
        await client.deleteIngress(nextIngress.ingressId).catch(() => undefined);
        throw error;
      }
    }
    ingress = nextIngress;
  } else if (!ingress) {
    ingress = await client.createIngress(IngressInput.WHIP_INPUT, {
      name: `Credi LIVE OBS · ${input.roomTitle.slice(0, 80)}`,
      roomName: input.roomName,
      participantIdentity,
      participantName: "Credi LIVE · OBS",
      participantMetadata: JSON.stringify({
        module: "CREDI-LIVE",
        roomId: input.roomId,
        ownerId: input.ownerId,
        source: "obs-whip",
      }),
      enableTranscoding: true,
    });
  }

  if (!ingress.ingressId || !ingress.url || !ingress.streamKey) {
    throw new Error("LIVEKIT_WHIP_CREDENTIALS_UNAVAILABLE");
  }

  return {
    ingressId: ingress.ingressId,
    participantIdentity,
    url: ingress.url,
    streamKey: ingress.streamKey,
  };
}

export async function endLiveKitSession(input: {
  roomName: string;
  ingressId?: string | null;
}): Promise<void> {
  const { apiHost, apiKey, apiSecret } = getConfig();
  const roomService = new RoomServiceClient(apiHost, apiKey, apiSecret);
  const ingressClient = new IngressClient(apiHost, apiKey, apiSecret);

  // DeleteRoom forcibly disconnects every participant, including viewers.
  // A scheduled room may not have been created by LiveKit yet.
  const activeRooms = await roomService.listRooms([input.roomName]);
  if (activeRooms.some((room) => room.name === input.roomName)) {
    await roomService.deleteRoom(input.roomName);
  }

  // Deleting the ingress invalidates the OBS WHIP endpoint for future sends.
  if (input.ingressId) {
    await ingressClient.deleteIngress(input.ingressId);
  }
}

export async function verifyLiveKitWebhook(rawBody: string, authorization: string | null) {
  if (!authorization) throw new Error("LIVEKIT_WEBHOOK_AUTH_MISSING");
  const { apiKey, apiSecret } = getConfig();
  const receiver = new WebhookReceiver(apiKey, apiSecret);
  return receiver.receive(rawBody, authorization);
}
