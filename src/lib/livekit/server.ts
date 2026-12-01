import 'server-only'

import { createHmac, randomUUID } from 'node:crypto'

type LiveKitVideoGrant = {
  room?: string
  roomJoin?: boolean
  roomCreate?: boolean
  roomAdmin?: boolean
  roomRecord?: boolean
  canPublish?: boolean
  canSubscribe?: boolean
  canPublishData?: boolean
}

type LiveKitConfig = {
  apiKey: string
  apiSecret: string
  serverUrl: string
  httpUrl: string
}

function config(): LiveKitConfig {
  const apiKey = process.env.LIVEKIT_API_KEY?.trim()
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim()
  const rawUrl = process.env.LIVEKIT_URL?.trim()

  if (!apiKey || !apiSecret || !rawUrl) {
    throw new Error('LIVEKIT_NOT_CONFIGURED')
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('LIVEKIT_URL_INVALID')
  }

  if (!['wss:', 'ws:', 'https:', 'http:'].includes(parsed.protocol)) {
    throw new Error('LIVEKIT_URL_INVALID')
  }

  const serverUrl = new URL(parsed.toString())
  if (serverUrl.protocol === 'https:') serverUrl.protocol = 'wss:'
  if (serverUrl.protocol === 'http:') serverUrl.protocol = 'ws:'

  const httpUrl = new URL(serverUrl.toString())
  httpUrl.protocol = serverUrl.protocol === 'wss:' ? 'https:' : 'http:'

  return {
    apiKey,
    apiSecret,
    serverUrl: serverUrl.toString().replace(/\/$/, ''),
    httpUrl: httpUrl.toString().replace(/\/$/, ''),
  }
}

export function isLiveKitConfigured() {
  return Boolean(
    process.env.LIVEKIT_API_KEY?.trim()
    && process.env.LIVEKIT_API_SECRET?.trim()
    && process.env.LIVEKIT_URL?.trim()
  )
}

export function liveKitRoomName(roomId: string) {
  return 'credi-live-' + roomId.toLowerCase()
}

function base64Url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url')
}

function signToken(identity: string, grant: LiveKitVideoGrant, ttlSeconds: number) {
  const settings = config()
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64Url(JSON.stringify({
    iss: settings.apiKey,
    sub: identity,
    name: identity,
    nbf: now - 5,
    exp: now + ttlSeconds,
    jti: randomUUID(),
    video: grant,
  }))
  const input = header + '.' + payload
  const signature = createHmac('sha256', settings.apiSecret).update(input).digest('base64url')
  return input + '.' + signature
}

export function createLiveKitPublisherToken(roomName: string, userId: string) {
  return {
    serverUrl: config().serverUrl,
    participantToken: signToken('credi-host-' + userId, {
      room: roomName,
      roomJoin: true,
      roomCreate: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    }, 60 * 45),
  }
}

function createServiceToken(roomName: string) {
  return signToken('credi-live-service', {
    room: roomName,
    roomAdmin: true,
    roomRecord: true,
  }, 60)
}

async function liveKitRpc<T>(service: 'Egress', method: string, roomName: string, payload: Record<string, unknown>): Promise<T> {
  const settings = config()
  const response = await fetch(settings.httpUrl + '/twirp/livekit.' + service + '/' + method, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + createServiceToken(roomName),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })

  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok) {
    const status = response.status
    const code = typeof result.code === 'string' ? result.code : 'LIVEKIT_REQUEST_FAILED'
    const error = new Error('LIVEKIT_EGRESS_' + code) as Error & { status?: number }
    error.status = status
    throw error
  }
  return result as T
}

export function cloudflareRtmpsDestination(input: {
  rtmps?: { url: string; streamKey: string }
}) {
  const endpoint = input.rtmps?.url?.trim()
  const streamKey = input.rtmps?.streamKey?.trim()
  if (!endpoint || !streamKey) throw new Error('CLOUDFLARE_RTMPS_NOT_AVAILABLE')

  let parsed: URL
  try {
    parsed = new URL(endpoint)
  } catch {
    throw new Error('CLOUDFLARE_RTMPS_INVALID')
  }

  if (parsed.protocol !== 'rtmps:' || !(parsed.hostname === 'cloudflare.com' || parsed.hostname.endsWith('.cloudflare.com'))) {
    throw new Error('CLOUDFLARE_RTMPS_UNTRUSTED')
  }

  return endpoint.replace(/\/+$/, '') + '/' + encodeURIComponent(streamKey)
}

export async function startCloudflareEgress(roomName: string, destination: string) {
  const result = await liveKitRpc<Record<string, unknown>>('Egress', 'StartEgress', roomName, {
    room_name: roomName,
    template: { layout: 'speaker' },
    outputs: [{
      stream: {
        protocol: 'rtmp',
        urls: [destination],
      },
    }],
    preset: 'H264_720P_30',
  })

  const egressId = typeof result.egress_id === 'string' ? result.egress_id : null
  if (!egressId) throw new Error('LIVEKIT_EGRESS_ID_MISSING')
  return { egressId, status: typeof result.status === 'string' ? result.status : 'starting' }
}

export async function stopCloudflareEgress(roomName: string, egressId: string) {
  const result = await liveKitRpc<Record<string, unknown>>('Egress', 'StopEgress', roomName, {
    egress_id: egressId,
  })
  return { egressId, status: typeof result.status === 'string' ? result.status : 'ending' }
}
