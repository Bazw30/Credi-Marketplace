import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { distributedRateLimit } from '@/lib/security/rate-limit'
import { getRequestIp } from '@/lib/security/auth'
import { isSameOrigin } from '@/lib/security/csrf'
import { requireApiAccountAccess } from '@/lib/auth/api-account-access'
import { endLiveKitSession } from '@/lib/livekit/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const createSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).default(''),
  scheduledAt: z.string().datetime().nullable().default(null),
  coverMedia: z.array(z.object({ type: z.enum(['image','video']), url: z.string().url().max(4096) })).max(4).default([]),
})

const patchSchema = z.object({
  roomId: z.string().uuid(),
  action: z.enum(['schedule','start','end','cancel','update']),
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  coverMedia: z.array(z.object({ type: z.enum(['image','video']), url: z.string().url().max(4096) })).max(4).optional(),
})

const errorResponse = (message:string,status:number,code:string) =>
  NextResponse.json({ success:false,error:message,code }, { status, headers:{'Cache-Control':'no-store'} })

async function resolveLiveRequestAuth(request: Request) {
  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null
  const supabase = bearer ? createAdminClient() : await createClient()
  const { data: { user }, error } = bearer
    ? await supabase.auth.getUser(bearer)
    : await supabase.auth.getUser()
  return { supabase, user, error, nativeBearer: bearer }
}

export async function GET(request: Request) {
  const { supabase, user, error:authError } = await resolveLiveRequestAuth(request)
  if(authError) return errorResponse('No fue posible verificar la sesión.',401,'AUTHENTICATION_ERROR')
  if(!user) return errorResponse('Debes iniciar sesión.',401,'UNAUTHENTICATED')
  const access = await requireApiAccountAccess(supabase, user.id)
  if (!access.ok) return errorResponse('La cuenta no cumple los requisitos de seguridad.',access.status,access.code)

  const [{data:rooms,error:roomError},{data:liveRooms}] = await Promise.all([
    supabase.from('chat_live_rooms').select('id,host_user_id,conversation_id,title,status,viewer_count,started_at,ended_at,description,cover_media,scheduled_at,replay_url,playback_url,stream_provider,viewer_peak,likes_count,shares_count,settings,created_at').eq('host_user_id',user.id).order('created_at',{ascending:false}).limit(50),
    supabase.from('chat_live_rooms').select('id,host_user_id,title,status,viewer_count,started_at,description,cover_media,scheduled_at,replay_url,playback_url,stream_provider,viewer_peak,likes_count,shares_count,settings,created_at').eq('status','live').eq('stream_provider','livekit').order('started_at',{ascending:false}).limit(30),
  ])
  if(roomError) return errorResponse('No fue posible cargar las sesiones LIVE.',500,'LIVE_ROOMS_UNAVAILABLE')
  const safeRooms=(rooms??[]).map(room => room.status==='live' && room.stream_provider!=='cloudflare_stream' && room.stream_provider!=='livekit'
    ? {...room,status:'scheduled',started_at:null}
    : room)
  return NextResponse.json({ rooms:safeRooms, discovery:liveRooms??[] }, { headers:{'Cache-Control':'private, no-store'} })
}

export async function POST(request:Request) {
  const requestId=crypto.randomUUID()
  try {
    const { supabase, user, error:authError, nativeBearer } = await resolveLiveRequestAuth(request)
    if(!nativeBearer && !isSameOrigin(request)) return errorResponse('Origen no autorizado.',403,'CSRF_VALIDATION_FAILED')
    if(authError) return errorResponse('No fue posible verificar la sesión.',401,'AUTHENTICATION_ERROR')
    if(!user) return errorResponse('Debes iniciar sesión.',401,'UNAUTHENTICATED')
    const access = await requireApiAccountAccess(supabase, user.id)
    if (!access.ok) return errorResponse('La cuenta no cumple los requisitos de seguridad.',access.status,access.code)

    const limit=await distributedRateLimit(supabase,'live:'+user.id+':'+getRequestIp(request),{limit:20,windowMs:60_000})
    if(!limit.success) return errorResponse('Demasiadas solicitudes. Inténtalo más tarde.',429,'RATE_LIMITED')
    const parsed=createSchema.safeParse(await request.json().catch(()=>null))
    if(!parsed.success) return errorResponse('La configuración LIVE no es válida.',400,'INVALID_LIVE_DATA')

    const p=parsed.data
    const scheduledAt=p.scheduledAt ? new Date(p.scheduledAt) : null
    if(scheduledAt && Number.isNaN(scheduledAt.getTime())) return errorResponse('La fecha LIVE no es válida.',400,'INVALID_SCHEDULE')
    const roomId = crypto.randomUUID()

    const status='scheduled'

    const {data:room,error}=await supabase.from('chat_live_rooms').insert({
      id:roomId,host_user_id:user.id,title:p.title,description:p.description,status,
      scheduled_at:scheduledAt?.toISOString()??null,started_at:null,
      cover_media:p.coverMedia,stream_provider:'livekit',
      settings:{q_and_a:true,comments:true,record_replay:false,product_pinning:true,moderation:true,reactions:true,guest_stage:true},
      metadata:{module:'CREDI-LIVE',version:'3.0',request_id:requestId,transport_state:'awaiting-livekit-source',recording_state:'egress_not_configured',livekit_room_name:`credi-live-${roomId}`}
    }).select('id,host_user_id,title,status,viewer_count,started_at,description,cover_media,scheduled_at,replay_url,playback_url,stream_provider,viewer_peak,likes_count,shares_count,settings,created_at').single()

    if(error||!room){console.error('[live:'+requestId+'] create failed',error);return errorResponse('No fue posible crear la sesión LIVE.',500,'LIVE_ROOM_CREATE_FAILED')}
    return NextResponse.json({success:true,room},{status:201,headers:{'Cache-Control':'no-store'}})
  } catch(error) {
    console.error('[live:'+requestId+'] unexpected',error)
    return errorResponse('No fue posible procesar la sesión LIVE.',500,'LIVE_INTERNAL_ERROR')
  }
}

export async function PATCH(request:Request) {
  const { supabase, user, error:authError, nativeBearer } = await resolveLiveRequestAuth(request)
  if(!nativeBearer && !isSameOrigin(request)) return errorResponse('Origen no autorizado.',403,'CSRF_VALIDATION_FAILED')
  if(authError) return errorResponse('No fue posible verificar la sesión.',401,'AUTHENTICATION_ERROR')
  if(!user) return errorResponse('Debes iniciar sesión.',401,'UNAUTHENTICATED')
  const access = await requireApiAccountAccess(supabase, user.id)
  if (!access.ok) return errorResponse('La cuenta no cumple los requisitos de seguridad.',access.status,access.code)

  const parsed=patchSchema.safeParse(await request.json().catch(()=>null))
  if(!parsed.success) return errorResponse('La operación LIVE no es válida.',400,'INVALID_LIVE_OPERATION')
  const p=parsed.data
  const {data:existing}=await supabase.from('chat_live_rooms').select('id,status,stream_provider,metadata').eq('id',p.roomId).eq('host_user_id',user.id).maybeSingle()
  if(!existing) return errorResponse('Sesión LIVE no encontrada.',404,'LIVE_ROOM_NOT_FOUND')
  if(p.action==='end' && existing.status==='ended') {
    return NextResponse.json({success:true,alreadyEnded:true,status:'ended'},{headers:{'Cache-Control':'no-store'}})
  }
  if(p.action==='cancel' && existing.status==='cancelled') {
    return NextResponse.json({success:true,alreadyCancelled:true,status:'cancelled'},{headers:{'Cache-Control':'no-store'}})
  }

  const updates:Record<string,unknown>={}
  if(p.title!==undefined) updates.title=p.title
  if(p.description!==undefined) updates.description=p.description
  if(p.coverMedia!==undefined) updates.cover_media=p.coverMedia
  if(p.scheduledAt!==undefined) updates.scheduled_at=p.scheduledAt
  if(p.action==='schedule'){
    if(!p.scheduledAt||new Date(p.scheduledAt).getTime()<=Date.now()) return errorResponse('Programa el LIVE para una fecha futura.',400,'INVALID_SCHEDULE')
    updates.status='scheduled';updates.started_at=null;updates.ended_at=null
  } else if(p.action==='start'){
    return errorResponse('La sesión se activa automáticamente cuando LiveKit confirma la publicación WebRTC o el ingreso OBS WHIP. Prepara primero la fuente desde el panel de transporte.',409,'LIVE_WAITING_FOR_SOURCE')
  } else if(p.action==='end' || p.action==='cancel'){
    if(existing.stream_provider==='livekit'){
      const metadata=(existing.metadata&&typeof existing.metadata==='object'?existing.metadata:{}) as Record<string,unknown>
      const roomName=typeof metadata.livekit_room_name==='string'?metadata.livekit_room_name:`credi-live-${p.roomId}`
      const ingressId=typeof metadata.livekit_ingress_id==='string'?metadata.livekit_ingress_id:null
      try{
        await endLiveKitSession({roomName,ingressId})
      }catch(error){
        console.error('[live:'+p.roomId+'] LiveKit teardown failed',error)
        return errorResponse('No fue posible cerrar completamente el transporte LiveKit. El estado de Credi no se marcó como finalizado.',502,'LIVEKIT_END_FAILED')
      }
      updates.metadata={
        ...metadata,
        livekit_transport_state:'ended',
        livekit_ingress_id:null,
        livekit_ingress_identity:null,
        livekit_ended_at:new Date().toISOString()
      }
    }
    updates.status=p.action==='end'?'ended':'cancelled'
    updates.ended_at=new Date().toISOString()
  }

  const {data:room,error}=await supabase.from('chat_live_rooms').update(updates).eq('id',p.roomId).eq('host_user_id',user.id)
    .select('id,host_user_id,title,status,viewer_count,started_at,ended_at,description,cover_media,scheduled_at,replay_url,playback_url,stream_provider,viewer_peak,likes_count,shares_count,settings,created_at').single()
  if(error||!room) return errorResponse('No fue posible actualizar la sesión LIVE.',500,'LIVE_UPDATE_FAILED')
  return NextResponse.json({success:true,room},{headers:{'Cache-Control':'no-store'}})
}