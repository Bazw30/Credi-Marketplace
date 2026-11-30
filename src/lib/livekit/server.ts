import "server-only";

import { IngressClient, AccessToken, WebhookReceiver } from "livekit-server-sdk";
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
  },
  options: { rotate?: boolean } = {},
): Promise<{ ingressId: string; url: string; streamKey: string }> {
  const { apiHost, apiKey, apiSecret } = getConfig();
  const client = new IngressClient(apiHost, apiKey, apiSecret);
  const participantIdentity = `credi-obs-${input.roomId}`;
  const existing = await client.listIngress({ roomName: input.roomName });
  let ingress = existing.find((item) => item.participantIdentity === participantIdentity);

  // Explicit owner action: delete the former WHIP endpoint before issuing a new key.
  if (options.rotate && ingress?.ingressId) {
    await client.deleteIngress(ingress.ingressId);
    ingress = undefined;
  }

  if (!ingress) {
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
      // WHIP transcoding generates compatible simulcast layers for viewers.
      enableTranscoding: true,
    });
  }

  if (!ingress.ingressId || !ingress.url || !ingress.streamKey) {
    throw new Error("LIVEKIT_WHIP_CREDENTIALS_UNAVAILABLE");
  }

  return {
    ingressId: ingress.ingressId,
    url: ingress.url,
    streamKey: ingress.streamKey,
  };
}

export async function verifyLiveKitWebhook(rawBody: string, authorization: string | null) {
  if (!authorization) throw new Error("LIVEKIT_WEBHOOK_AUTH_MISSING");
  const { apiKey, apiSecret } = getConfig();
  const receiver = new WebhookReceiver(apiKey, apiSecret);
  return receiver.receive(rawBody, authorization);
}
