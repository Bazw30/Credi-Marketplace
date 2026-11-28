import { GET as readinessCheck } from "../route"
import { requestIdFrom } from "@/lib/api/contract"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return readinessCheck(request)
}

export async function HEAD(request: Request) {
  const response = await readinessCheck(request)
  return new Response(null, {
    status: response.status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "X-Request-ID": response.headers.get("X-Request-ID") ?? requestIdFrom(request),
    },
  })
}
