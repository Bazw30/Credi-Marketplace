'use client'

import { useEffect, useRef, useState } from 'react'
import { Room, RoomEvent } from 'livekit-client'

export function LiveKitViewer({ roomId }: { roomId: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState('Conectando al canal LIVE…')

  useEffect(() => {
    let disposed = false
    let room: Room | null = null

    async function connect() {
      try {
        const response = await fetch('/api/live/transport', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, mode: 'viewer' }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'No fue posible acceder a esta transmisión.')
        if (disposed) return

        room = new Room({ adaptiveStream: true, dynacast: true })
        room.on(RoomEvent.Reconnecting, () => setStatus('Recuperando la conexión…'))
        room.on(RoomEvent.Reconnected, () => setStatus('Conectado a Credi LIVE'))
        room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          const element = track.attach()
          element.className = 'h-full max-h-full w-full rounded-xl object-contain'
          if (element instanceof HTMLVideoElement) {
            element.autoplay = true
            element.playsInline = true
            element.controls = true
          } else if (element instanceof HTMLAudioElement) {
            element.autoplay = true
          }
          element.dataset.trackSid = publication.trackSid
          element.dataset.participant = participant.identity
          containerRef.current?.appendChild(element)
          setStatus('Conectado a Credi LIVE')
        })
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          for (const element of track.detach()) element.remove()
        })
        await room.connect(data.serverUrl, data.token)
        if (!disposed) setStatus('Esperando la señal de vídeo…')
      } catch (error) {
        if (!disposed) setStatus(error instanceof Error ? error.message : 'No fue posible conectar con Credi LIVE.')
      }
    }

    void connect()
    return () => {
      disposed = true
      void room?.disconnect()
      containerRef.current?.replaceChildren()
    }
  }, [roomId])

  return (
    <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-[1.5rem] bg-slate-950 p-2">
      <div ref={containerRef} className="flex h-full w-full items-center justify-center gap-2" />
      <p className="absolute bottom-3 left-3 rounded-lg bg-slate-950/75 px-3 py-1.5 text-[10px] font-bold text-white">{status}</p>
    </div>
  )
}
