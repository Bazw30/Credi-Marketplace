import { expect, test } from "@playwright/test";

test.describe("Credi LIVE — LiveKit webhook HTTP boundary", () => {
  test("rejects an unsigned event with 401", async ({ request }) => {
    const response = await request.post("/api/live/livekit-webhook", {
      data: {
        id: "playwright-unsigned-event",
        event: "room_started",
        room: { name: "credi-live-11111111-1111-4111-8111-111111111111" },
      },
      headers: { "content-type": "application/webhook+json" },
    });

    expect(response.status()).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ success: false });
  });

  test("rejects an oversized payload before attempting signature verification", async ({ request }) => {
    const response = await request.post("/api/live/livekit-webhook", {
      data: "x".repeat(1_000_001),
      headers: { "content-type": "application/webhook+json" },
    });

    expect(response.status()).toBe(413);
  });

  test("rejects non-POST requests", async ({ request }) => {
    const response = await request.get("/api/live/livekit-webhook");
    expect(response.status()).toBe(405);
  });
});
