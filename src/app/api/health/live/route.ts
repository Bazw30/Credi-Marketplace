import { apiJson, requestIdFrom } from "@/lib/api/contract"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return apiJson(
    {
      status: "ok",
      service: "credi-marketplace",
      check: "liveness",
      timestamp: new Date().toISOString(),
      deployment: process.env.VERCEL_DEPLOYMENT_ID ?? null,
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? null,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
      requestId: requestIdFrom(request),
    },
  )
}

export async function HEAD(request: Request) {
  const response = await GET(request)
  return new Response(null, {
    status: response.status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "X-Request-ID": response.headers.get("X-Request-ID") ?? requestIdFrom(request),
    },
  })
}
