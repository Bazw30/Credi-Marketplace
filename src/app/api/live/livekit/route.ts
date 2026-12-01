import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isSameOrigin } from '@/lib/security/csrf'
import { requireApiAccountAccess } from '@/lib/auth/api-account-access'
import {
  cloudflareStreamFailure,
  getLiveInput,
  isCloudflareConfigured,
} from '@/lib/cloudflare/stream'
import {
  cloudflareRtmpsDestination,
  createLiveKitPublisherToken,
  isLiveKitConfigured,
  liveKitRoomName,
  startCloudflareEgress,
  stopCloudflareEgress,
} from '@/lib/livekit/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const schema = z.object({
  roomId: z.string().uuid(),
  action: z.enum(['token', 'start-egress', 'stop-egress', 'diagnostics']),
})

const errorResponse = (message: string, status: number, code: string) =>
  NextResponse.json({ success: false, error: message, code }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return errorResponse('Origen no autorizado.', 403, 'CSRF_VALIDATION_FAILED')

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return errorResponse('Debes iniciar sesión.', 401, 'UNAUTHENTICATED')

  const access = await requireApiAccountAccess(supabase, user.id)
  if (!access.ok) return errorResponse('La cuenta no cumple los requisitos de seguridad.', access.status, access.code)

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errorResponse('Operación LiveKit inválida.', 400, 'INVALID_LIVEKIT_OPERATION')

  const { roomId, action } = parsed.data
  const { data: room, error: roomError } = await supabase
    .from('chat_live_rooms')
    .select('id,title,status,host_user_id,stream_provider,metadata')
    .eq('id', roomId)
    .eq('host_user_id', user.id)
    .maybeSingle()

  if (roomError || !room) return errorResponse('Sala LIVE no encontrada.', 404, 'LIVE_ROOM_NOT_FOUND')

  if (!isLiveKitConfigured()) {
    return errorResponse('LiveKit no está configurado. Añade LIVEKIT_URL, LIVEKIT_API_KEY y LIVEKIT_API_SECRET como secretos de servidor.', 503, 'LIVEKIT_NOT_CONFIGURED')
  }
  if (!isCloudflareConfigured()) {
    return errorResponse('Cloudflare Stream no está configurado para la entrega y el replay de Credi LIVE.', 503, 'CLOUDFLARE_STREAM_NOT_CONFIGURED')
  }

  const metadata = (room.metadata && typeof room.metadata === 'object' && !Array.isArray(room.metadata)
    ? room.metadata
    : {}) as Record<string, unknown>
  const inputId = typeof metadata.cloudflare_live_input_id === 'string'
    ? metadata.cloudflare_live_input_id
    : null
  const roomName = typeof metadata.livekit_room_name === 'string'
    ? metadata.livekit_room_name
    : liveKitRoomName(room.id)

  if (!inputId) {
    return errorResponse('Primero provisiona la entrada LIVE de Cloudflare desde el panel Credi.', 409, 'CLOUDFLARE_INPUT_NOT_PROVISIONED')
  }

  try {
    if (action === 'token') {
      if (['ended', 'cancelled'].includes(room.status)) {
        return errorResponse('Esta sesión ya terminó y no admite una nueva emisión.', 409, 'LIVE_ROOM_CLOSED')
      }

      if (metadata.livekit_room_name !== roomName) {
        const { error } = await supabase.from('chat_live_rooms')
          .update({
            metadata: { ...metadata, livekit_room_name: roomName, livekit_provider: 'livekit_cloud' },
          })
          .eq('id', room.id)
          .eq('host_user_id', user.id)
        if (error) return errorResponse('No se pudo vincular la sala LiveKit con Credi.', 500, 'LIVEKIT_ROOM_LINK_FAILED')
      }

      const credentials = createLiveKitPublisherToken(roomName, user.id)
      return NextResponse.json({
        success: true,
        roomName,
        serverUrl: credentials.serverUrl,
        participantToken: credentials.participantToken,
        expiresInSeconds: 2700,
      }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'diagnostics') {
      const input = await getLiveInput(inputId)
      return NextResponse.json({
        success: true,
        roomName,
        livekit: {
          configured: true,
          roomLinked: metadata.livekit_room_name === roomName,
          egressId: typeof metadata.livekit_egress_id === 'string' ? metadata.livekit_egress_id : null,
          egressState: typeof metadata.livekit_egress_state === 'string' ? metadata.livekit_egress_state : 'not_started',
          lastStartedAt: typeof metadata.livekit_egress_started_at === 'string' ? metadata.livekit_egress_started_at : null,
        },
        cloudflare: {
          inputId,
          enabled: input.enabled,
          status: input.status || 'unknown',
          playback: {
            hls: Boolean(input.playback?.hls),
            dash: Boolean(input.playback?.dash),
          },
          recordingMode: input.recording?.mode || 'automatic',
        },
      }, { headers: { 'Cache-Control': 'no-store' } })
    }

    if (action === 'start-egress') {
      if (['ended', 'cancelled'].includes(room.status)) {
        return errorResponse('No puedes emitir en una sesión cerrada.', 409, 'LIVE_ROOM_CLOSED')
      }

      const existingEgressId = typeof metadata.livekit_egress_id === 'string'
        ? metadata.livekit_egress_id
        : null
      const existingState = typeof metadata.livekit_egress_state === 'string'
        ? metadata.livekit_egress_state.toLowerCase()
        : 'not_started'
      if (existingEgressId && ['starting', 'active', 'egress_starting', 'egress_active'].includes(existingState)) {
        return NextResponse.json({
          success: true,
          egressId: existingEgressId,
          status: existingState,
          reused: true,
        }, { headers: { 'Cache-Control': 'no-store' } })
      }

      const input = await getLiveInput(inputId)
      if (!input.enabled) {
        return errorResponse('La entrada de Cloudflare está deshabilitada. Recupera el transporte antes de iniciar la emisión.', 409, 'CLOUDFLARE_INPUT_DISABLED')
      }

      const destination = cloudflareRtmpsDestination(input)
      const egress = await startCloudflareEgress(roomName, destination)
      const startedAt = new Date().toISOString()
      const nextMetadata = {
        ...metadata,
        livekit_room_name: roomName,
        livekit_provider: 'livekit_cloud',
        livekit_egress_id: egress.egressId,
        livekit_egress_state: 'starting',
        livekit_egress_started_at: startedAt,
        livekit_egress_stopped_at: null,
        transport: 'livekit-cloudflare-stream',
        transport_version: '2026-12',
      }

      const { error: updateError } = await supabase.from('chat_live_rooms')
        .update({ metadata: nextMetadata })
        .eq('id', room.id)
        .eq('host_user_id', user.id)

      if (updateError) {
        try { await stopCloudflareEgress(roomName, egress.egressId) } catch { /* best-effort cleanup */ }
        return errorResponse('LiveKit inició la salida, pero Credi no pudo guardar su seguimiento. La salida se detuvo para evitar una emisión huérfana.', 500, 'LIVEKIT_EGRESS_TRACKING_FAILED')
      }

      return NextResponse.json({
        success: true,
        egressId: egress.egressId,
        status: egress.status,
        destination: 'cloudflare_stream',
      }, { status: 202, headers: { 'Cache-Control': 'no-store' } })
    }

    const egressId = typeof metadata.livekit_egress_id === 'string'
      ? metadata.livekit_egress_id
      : null
    if (!egressId) {
      return NextResponse.json({ success: true, stopped: true, status: 'not_started' }, {
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    const result = await stopCloudflareEgress(roomName, egressId)
    const stoppedAt = new Date().toISOString()
    const { error: updateError } = await supabase.from('chat_live_rooms')
      .update({
        metadata: {
          ...metadata,
          livekit_egress_state: 'stopped',
          livekit_egress_stopped_at: stoppedAt,
        },
      })
      .eq('id', room.id)
      .eq('host_user_id', user.id)

    if (updateError) return errorResponse('La salida se detuvo, pero Credi no pudo actualizar su estado.', 500, 'LIVEKIT_EGRESS_STATUS_UPDATE_FAILED')
    return NextResponse.json({
      success: true,
      stopped: true,
      egressId: result.egressId,
      status: result.status,
    }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const failure = cloudflareStreamFailure(error)
    const message = error instanceof Error && error.message.startsWith('LIVEKIT_')
      ? 'LiveKit no pudo completar la operación de emisión. Comprueba el estado de la sala y del servicio Egress.'
      : error instanceof Error && error.message.startsWith('CLOUDFLARE_RTMPS_')
        ? 'No se pudo preparar la salida privada hacia Cloudflare Stream.'
        : failure.message
    const code = error instanceof Error && error.message.startsWith('LIVEKIT_')
      ? error.message
      : error instanceof Error && error.message.startsWith('CLOUDFLARE_RTMPS_')
        ? error.message
        : failure.code
    const status = (error as Error & { status?: number }).status
    return errorResponse(message, status && status >= 400 && status < 600 ? status : failure.status, code)
  }
}
