'use client'

import { useEffect, useRef, useState } from 'react'
import { ConnectionQuality, createLocalTracks, Room, RoomEvent, Track, VideoPresets } from 'livekit-client'

type PublisherMode = 'mobile' | 'desktop'
type WhipCredentials = { url: string; streamKey: string; ingressId: string }

export function LiveKitTransportPanel({ roomId }: { roomId: string }) {
  const [busy, setBusy] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publisherStatus, setPublisherStatus] = useState('Sin conexión')
  const [publisherQuality, setPublisherQuality] = useState('Sin medir')
  const [message, setMessage] = useState('')
  const [whip, setWhip] = useState<WhipCredentials | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const roomRef = useRef<Room | null>(null)
  const tracksRef = useRef<Awaited<ReturnType<typeof createLocalTracks>>>([])
  const previewRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    return () => {
      const room = roomRef.current
      roomRef.current = null
      void room?.disconnect()
      for (const track of tracksRef.current) {
        track.detach()
        track.stop()
      }
      tracksRef.current = []
    }
  }, [])

  async function startPublisher(nextMode: PublisherMode) {
    if (busy || publishing) return
    setBusy(true)
    setMessage('')
    setPublisherStatus('Solicitando acceso seguro…')
    try {
      const response = await fetch('/api/live/transport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, mode: nextMode }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'No fue posible autorizar el publicador.')

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        },
      })
      room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
        if (participant.identity !== room.localParticipant.identity) return
        const qualityLabel = {
          [ConnectionQuality.Excellent]: 'Excelente',
          [ConnectionQuality.Good]: 'Buena',
          [ConnectionQuality.Poor]: 'Débil',
          [ConnectionQuality.Lost]: 'Perdida',
          [ConnectionQuality.Unknown]: 'Sin medir',
        }[quality] ?? 'Sin medir'
        setPublisherQuality(qualityLabel)
        if (quality === ConnectionQuality.Lost) {
          setPublisherStatus('Conexión perdida · intentando recuperar…')
        } else if (quality === ConnectionQuality.Poor) {
          setPublisherStatus('Red débil · adaptando la calidad…')
        } else if (quality === ConnectionQuality.Good || quality === ConnectionQuality.Excellent) {
          setPublisherStatus('WebRTC conectado')
        }
      })
      room.on(RoomEvent.Reconnecting, () => setPublisherStatus('Recuperando conexión e ICE…'))
      room.on(RoomEvent.Reconnected, () => setPublisherStatus('Conexión WebRTC recuperada'))
      room.on(RoomEvent.Disconnected, () => {
        setPublishing(false)
        setPublisherStatus('Desconectado')
      })

      await room.connect(data.serverUrl, data.token)
      roomRef.current = room
      setPublisherStatus('Solicitando cámara y micrófono…')
      const tracks = await createLocalTracks({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: { facingMode: 'user', resolution: VideoPresets.h720.resolution },
      })
      tracksRef.current = tracks

      const videoTrack = tracks.find((track) => track.kind === Track.Kind.Video)
      if (videoTrack && previewRef.current) videoTrack.attach(previewRef.current)

      for (const track of tracks) {
        if (track.kind === Track.Kind.Video) {
          await room.localParticipant.publishTrack(track, {
            source: Track.Source.Camera,
            simulcast: true,
            videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          })
        } else {
          await room.localParticipant.publishTrack(track, { source: Track.Source.Microphone })
        }
      }

      setPublishing(true)
      setPublisherStatus(nextMode === 'mobile' ? 'Móvil WebRTC · publicando' : 'PC WebRTC · publicando')
      setMessage('Señal publicada directamente en LiveKit Edge. El SDK gestiona la recuperación ICE y la adaptación de capas.')
    } catch (error) {
      const room = roomRef.current
      roomRef.current = null
      await room?.disconnect()
      for (const track of tracksRef.current) {
        track.detach()
        track.stop()
      }
      tracksRef.current = []
      setPublishing(false)
      setPublisherStatus('No conectado')
      setMessage(error instanceof Error ? error.message : 'No fue posible iniciar WebRTC.')
    } finally {
      setBusy(false)
    }
  }

  async function stopPublisher() {
    setBusy(true)
    try {
      const room = roomRef.current
      roomRef.current = null
      await room?.disconnect()
      for (const track of tracksRef.current) {
        track.detach()
        track.stop()
      }
      tracksRef.current = []
      setPublishing(false)
      setPublisherStatus('Desconectado')
      setPublisherQuality('Sin medir')
      setMessage('Publicador desconectado. La sesión LIVE finalizará cuando el host cierre la sala.')
    } finally {
      setBusy(false)
    }
  }

  async function provisionWhip(rotate = false) {
    if (busy) return
    setBusy(true)
    setMessage('')
    setWhip(null)
    try {
      const response = await fetch('/api/live/transport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, mode: rotate ? 'obs-rotate' : 'obs' }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'No fue posible crear el ingreso WHIP.')
      setWhip({ url: data.url, streamKey: data.streamKey, ingressId: data.ingressId })
      setMessage(rotate ? 'Clave WHIP anterior invalidada. OBS debe reconectarse con la nueva clave.' : 'Ingreso OBS WHIP preparado. La clave se muestra solo al host autenticado y no se guarda en Supabase.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible preparar OBS WHIP.')
    } finally {
      setBusy(false)
    }
  }

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyStatus(`${label} copiado`)
    } catch {
      setCopyStatus('El navegador no permitió copiar; selecciona el campo manualmente.')
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.16em] text-[var(--primary)]">Transporte de producción · LiveKit Edge</p>
          <h3 className="mt-1 text-lg font-black">Tres entradas, una sola sala LIVE</h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--muted)]">El transporte se provisiona en el backend autenticado. Ninguna clave de API de LiveKit llega al navegador ni se guarda en Supabase.</p>
        </div>
        <span className="rounded-full bg-[var(--surface-secondary)] px-3 py-1.5 text-[10px] font-black text-[var(--muted)]">Control LiveKit desde backend</span>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
          <p className="text-xs font-black">App móvil · WebRTC / TWCC</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Cliente web móvil/PWA para validar WebRTC, TWCC, simulcast y recuperación ICE al cambiar de Wi-Fi a datos móviles. El mismo endpoint entrega tokens al SDK móvil nativo.</p>
          <button type="button" disabled={busy || publishing} onClick={() => void startPublisher('mobile')} className="mt-3 w-full rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-black text-white disabled:opacity-50">Probar cliente móvil web</button>
        </article>

        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
          <p className="text-xs font-black">PC · WebRTC directo / Electron</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Cliente web de escritorio conectado directamente a LiveKit Edge. El contrato de token también sirve para Electron; el binario Electron todavía no está incluido en este repositorio.</p>
          <button type="button" disabled={busy || publishing} onClick={() => void startPublisher('desktop')} className="mt-3 w-full rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-black text-white disabled:opacity-50">Probar cliente PC web</button>
        </article>

        <article className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4">
          <p className="text-xs font-black">OBS externo · WHIP</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Ingress WHIP con transcoding habilitado y capas simulcast para espectadores con redes diferentes.</p>
          <button type="button" disabled={busy} onClick={() => void provisionWhip()} className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-black disabled:opacity-50">Preparar OBS WHIP</button>
        </article>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-lg bg-[var(--surface-secondary)] px-3 py-2 font-bold">Estado: {publisherStatus}</span>
        <span className="rounded-lg bg-[var(--surface-secondary)] px-3 py-2 font-bold">Calidad de red: {publisherQuality}</span>
        {publishing && <button type="button" disabled={busy} onClick={() => void stopPublisher()} className="rounded-lg bg-rose-600 px-3 py-2 font-black text-white disabled:opacity-50">Detener publicador</button>}
      </div>

      {publishing && <video ref={previewRef} muted autoPlay playsInline className="mt-4 aspect-video max-h-72 w-full rounded-xl bg-slate-950 object-contain" />}

      {whip && (
        <div className="mt-4 grid gap-3 rounded-xl border border-[var(--border)] p-4">
          <div>
            <p className="text-xs font-black">OBS · Servidor WHIP</p>
            <div className="mt-1 flex gap-2">
              <input aria-label="Servidor WHIP" readOnly value={whip.url} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-mono" />
              <button type="button" onClick={() => void copyValue(whip.url, 'Servidor WHIP')} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">Copiar</button>
            </div>
          </div>
          <div>
            <p className="text-xs font-black">Clave de emisión WHIP</p>
            <div className="mt-1 flex gap-2">
              <input aria-label="Clave WHIP" readOnly value={whip.streamKey} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-mono" />
              <button type="button" onClick={() => void copyValue(whip.streamKey, 'Clave WHIP')} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">Copiar</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] leading-5 text-[var(--muted)]">En OBS selecciona WHIP como servicio, pega servidor y clave, y activa Dynamic Bitrate si tu versión lo admite para WHIP. No compartas esta clave.</p>
            <button type="button" disabled={busy} onClick={() => void provisionWhip(true)} className="shrink-0 rounded-lg border border-rose-500/30 px-3 py-2 text-[10px] font-black text-rose-700 disabled:opacity-50">Rotar clave WHIP</button>
          </div>
        </div>
      )}

      {(message || copyStatus) && <p role="status" className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-xs">{message || copyStatus}</p>}
    </section>
  )
}
