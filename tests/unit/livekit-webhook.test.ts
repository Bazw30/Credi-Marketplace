import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  verifyLiveKitWebhook: vi.fn(),
  updatePayloads: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("@/lib/livekit/server", () => ({
  verifyLiveKitWebhook: mocks.verifyLiveKitWebhook,
}));

import { POST } from "@/app/api/live/livekit-webhook/route";

const roomId = "11111111-1111-4111-8111-111111111111";
const roomName = `credi-live-${roomId}`;

function configureRoom(overrides: Record<string, unknown> = {}) {
  const room = {
    id: roomId,
    status: "scheduled",
    started_at: null,
    metadata: {
      livekit_room_name: roomName,
      livekit_recent_event_ids: [],
    },
    ...overrides,
  };

  type QueryChain = {\n    select: (...args: unknown[]) => QueryChain;\n    limit: (...args: unknown[]) => QueryChain;\n    eq: (...args: unknown[]) => QueryChain;\n    contains: (...args: unknown[]) => QueryChain;\n    maybeSingle: () => Promise<{ data: typeof room; error: null }>;\n  };\n  const query = {} as QueryChain;
  query.select = vi.fn(() => query);
  query.limit = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.contains = vi.fn(() => query);
  query.maybeSingle = vi.fn(async () => ({ data: room, error: null }));

  const updateQuery = {
    eq: vi.fn(async () => ({ error: null })),
  };
  const table = {
    ...query,
    update: vi.fn((payload: Record<string, unknown>) => {
      mocks.updatePayloads.push(payload);
      return updateQuery;
    }),
  };
  const supabase = { from: vi.fn(() => table) };
  mocks.createAdminClient.mockReturnValue(supabase);

  return { room, supabase, table };
}

function request() {
  return new Request("https://credi.example/api/live/livekit-webhook", {
    method: "POST",
    headers: { "content-type": "application/webhook+json", authorization: "Bearer signed-test" },
    body: JSON.stringify({ test: true }),
  });
}

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: "evt-001",
    event: "room_started",
    room: { name: roomName },
    ...overrides,
  };
}

describe("LiveKit webhook endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updatePayloads.length = 0;
  });

  it("rejects a missing or invalid signature with 401 before database access", async () => {
    mocks.verifyLiveKitWebhook.mockRejectedValue(new Error("invalid signature"));

    const response = await POST(new Request("https://credi.example/api/live/livekit-webhook", {
      method: "POST",
      body: JSON.stringify({ event: "room_started" }),
    }));

    expect(response.status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it("acknowledges a duplicate event ID without writing to the room", async () => {
    configureRoom({
      metadata: {
        livekit_room_name: roomName,
        livekit_recent_event_ids: ["evt-duplicate"],
      },
    });
    mocks.verifyLiveKitWebhook.mockResolvedValue(event({ id: "evt-duplicate" }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true, duplicate: true });
    expect(mocks.updatePayloads).toHaveLength(0);
  });

  it("records room_started but does not activate LIVE by itself", async () => {
    configureRoom();
    mocks.verifyLiveKitWebhook.mockResolvedValue(event({ id: "evt-room-started" }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.updatePayloads).toHaveLength(1);
    const update = mocks.updatePayloads[0];
    expect(update.status).toBeUndefined();
    expect((update.metadata as Record<string, unknown>).livekit_room_state).toBe("started");
  });

  it("activates LIVE only for the expected OBS ingress_started event", async () => {
    configureRoom({
      metadata: {
        livekit_room_name: roomName,
        livekit_ingress_id: "ingress-expected",
        livekit_recent_event_ids: [],
      },
    });
    mocks.verifyLiveKitWebhook.mockResolvedValue(event({
      id: "evt-ingress-started",
      event: "ingress_started",
      ingressInfo: { ingressId: "ingress-expected" },
    }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.updatePayloads[0].status).toBe("live");
    expect((mocks.updatePayloads[0].metadata as Record<string, unknown>).livekit_transport_state).toBe("publishing");
  });

  it("activates LIVE for track_published only when the publisher is the expected host", async () => {
    configureRoom({
      metadata: {
        livekit_room_name: roomName,
        livekit_host_identity: "credi-host-owner",
        livekit_recent_event_ids: [],
      },
    });
    mocks.verifyLiveKitWebhook.mockResolvedValue(event({
      id: "evt-track-published",
      event: "track_published",
      participant: { identity: "credi-host-owner" },
    }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.updatePayloads[0].status).toBe("live");
  });

  it("does not activate LIVE for participant_joined alone", async () => {
    configureRoom();
    mocks.verifyLiveKitWebhook.mockResolvedValue(event({
      id: "evt-participant-joined",
      event: "participant_joined",
      participant: { identity: "viewer-1" },
    }));

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.updatePayloads[0].status).toBeUndefined();
  });
});
