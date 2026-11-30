import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const liveKit = vi.hoisted(() => ({
  handlers: {} as Record<string, (...args: unknown[]) => void>,
  createLocalTracks: vi.fn(),
  room: {
    on: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    localParticipant: {
      identity: "credi-host-test",
      publishTrack: vi.fn(),
    },
  },
}));

vi.mock("livekit-client", () => ({
  ConnectionQuality: {
    Excellent: "excellent",
    Good: "good",
    Poor: "poor",
    Lost: "lost",
    Unknown: "unknown",
  },
  RoomEvent: {
    ConnectionQualityChanged: "connectionQualityChanged",
    Reconnecting: "reconnecting",
    Reconnected: "reconnected",
    Disconnected: "disconnected",
  },
  Room: vi.fn(function RoomMock() { return liveKit.room; }),
  Track: {
    Kind: { Video: "video", Audio: "audio" },
    Source: { Camera: "camera", Microphone: "microphone" },
  },
  VideoPresets: {
    h180: {},
    h360: {},
    h720: { resolution: { width: 1280, height: 720 } },
  },
  createLocalTracks: liveKit.createLocalTracks,
}));

import { LiveKitTransportPanel } from "@/components/live/LiveKitTransportPanel";

describe("LiveKit transport connection-quality UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    liveKit.handlers = {};
    liveKit.room.on.mockImplementation((name: string, handler: (...args: unknown[]) => void) => {
      liveKit.handlers[name] = handler;
      return liveKit.room;
    });
    liveKit.room.connect.mockResolvedValue(undefined);
    liveKit.createLocalTracks.mockResolvedValue([]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ serverUrl: "wss://example.livekit.cloud", token: "test-token" }),
    }));
  });

  it("renders weak/lost network and reconnecting states from actual LiveKit SDK events", async () => {
    render(<LiveKitTransportPanel roomId="11111111-1111-4111-8111-111111111111" />);

    fireEvent.click(screen.getByRole("button", { name: "Probar cliente móvil web" }));
    await waitFor(() => expect(screen.getByText(/Estado: Móvil WebRTC · publicando/)).toBeInTheDocument());

    act(() => liveKit.handlers.connectionQualityChanged("poor", { identity: "credi-host-test" }));
    expect(screen.getByText(/Red débil · adaptando la calidad/)).toBeInTheDocument();
    expect(screen.getByText(/Calidad de red: Débil/)).toBeInTheDocument();

    act(() => liveKit.handlers.connectionQualityChanged("lost", { identity: "credi-host-test" }));
    expect(screen.getByText(/Conexión perdida · intentando recuperar/)).toBeInTheDocument();
    expect(screen.getByText(/Calidad de red: Perdida/)).toBeInTheDocument();

    act(() => liveKit.handlers.reconnecting());
    expect(screen.getByText(/Recuperando conexión e ICE/)).toBeInTheDocument();

    act(() => liveKit.handlers.reconnected());
    expect(screen.getByText(/Conexión WebRTC recuperada/)).toBeInTheDocument();
  });

  it("ignores quality events emitted by another participant", async () => {
    render(<LiveKitTransportPanel roomId="11111111-1111-4111-8111-111111111111" />);

    fireEvent.click(screen.getByRole("button", { name: "Probar cliente móvil web" }));
    await waitFor(() => expect(liveKit.room.connect).toHaveBeenCalled());

    liveKit.handlers.connectionQualityChanged("poor", { identity: "another-participant" });

    expect(screen.getByText(/Estado: Móvil WebRTC · publicando/)).toBeInTheDocument();
    expect(screen.getByText(/Calidad de red: Sin medir/)).toBeInTheDocument();
  });
});
