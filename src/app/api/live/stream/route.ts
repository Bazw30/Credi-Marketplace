import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The Cloudflare Live Input / RTMPS path is retired for new Credi LIVE sessions.
 * Historical Cloudflare webhook/replay handling remains independent.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "El transporte RTMPS de Cloudflare fue retirado. Usa WebRTC o OBS mediante WHIP en /api/live/transport.",
      code: "LIVE_TRANSPORT_REPLACED",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
