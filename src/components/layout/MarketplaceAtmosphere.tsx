'use client'

import { useEffect, useRef, useState } from 'react'

export default function MarketplaceAtmosphere() {
  const layerRef = useRef<HTMLDivElement>(null)
  const lastScroll = useRef({ y: 0, at: 0 })
  const scrollTimer = useRef<number | null>(null)
  const frame = useRef<number | null>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
    if (reducedMotion || saveData) {
      setPaused(true)
      return
    }

    const onPointerMove = (event: PointerEvent) => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => {
        const x = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2
        const y = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2
        layer.style.setProperty('--ambient-x', x.toFixed(3))
        layer.style.setProperty('--ambient-y', y.toFixed(3))
      })
    }

    const onScroll = () => {
      const now = performance.now()
      const y = window.scrollY
      const elapsed = Math.max(now - lastScroll.current.at, 1)
      const velocity = Math.abs(y - lastScroll.current.y) / elapsed
      lastScroll.current = { y, at: now }
      if (velocity > 1.1) setPaused(true)
      if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current)
      scrollTimer.current = window.setTimeout(() => setPaused(false), 220)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('scroll', onScroll)
      if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current)
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [])

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      data-paused={paused}
      className="credi-ambient fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
    />
  )
}
