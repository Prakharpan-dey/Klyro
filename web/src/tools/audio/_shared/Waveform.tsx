import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { peaks, type Range } from '@/ops/audio/edit'
import { durationOf, formatStamp, type Pcm } from '@/ops/audio/types'
import { cn } from '@/lib/utils'

/**
 * The decoded sound drawn as a waveform, one column per pixel. Shared by the
 * audio tools: trim drags its handles on it, silence shades what will go,
 * split marks its cuts, and the recorder shows the take.
 */

interface WaveformProps {
  pcm?: Pcm
  height?: number
  /** start and end handles, in seconds; omit for a picture without handles */
  selection?: [number, number]
  onSelectionChange?: (range: [number, number]) => void
  /** shade inside the selection (it will be removed) instead of outside it */
  shadeInside?: boolean
  /** stretches drawn in the warning colour, e.g. silences that will go */
  shaded?: Range[]
  /** thin lines across the wave, e.g. where a split will cut */
  marks?: number[]
  playhead?: number
  onSeek?: (seconds: number) => void
  /** shortest selection the handles allow, in seconds */
  minLength?: number
  className?: string
}

function cssColor(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

export function Waveform({
  pcm,
  height = 120,
  selection,
  onSelectionChange,
  shadeInside = false,
  shaded,
  marks,
  playhead,
  onSeek,
  minLength = 0.1,
  className,
}: WaveformProps) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  const duration = pcm ? durationOf(pcm) : 0

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // the outline only changes with the file and the width, not with the handles
  const outline = useMemo(() => (pcm && width ? peaks(pcm, width) : undefined), [pcm, width])

  useEffect(() => {
    const el = canvas.current
    if (!el || !width) return
    const ratio = window.devicePixelRatio || 1
    el.width = Math.round(width * ratio)
    el.height = Math.round(height * ratio)
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const wave = cssColor('--primary', '#4db8ff')
    const line = cssColor('--line', '#1e4874')
    const warn = cssColor('--egress', '#ffb454')
    const dim = cssColor('--background', '#04070d')
    const mid = height / 2

    ctx.fillStyle = line
    ctx.fillRect(0, Math.floor(mid), width, 1)

    if (outline) {
      // a quiet recording would draw as a flat line, so the drawing is scaled
      // up to its own peak; capped, so room hiss does not look like speech
      let loudest = 0
      for (let x = 0; x < width; x++) {
        loudest = Math.max(loudest, outline.max[x], -outline.min[x])
      }
      const scale = loudest > 0 ? Math.min(16, 0.95 / loudest) : 1
      ctx.fillStyle = wave
      for (let x = 0; x < width; x++) {
        const top = mid - outline.max[x] * scale * mid
        const bottom = mid - outline.min[x] * scale * mid
        ctx.fillRect(x, top, 1, Math.max(1, bottom - top))
      }
    }

    const at = (t: number) => (duration ? (t / duration) * width : 0)

    for (const r of shaded ?? []) {
      ctx.globalAlpha = 0.35
      ctx.fillStyle = warn
      ctx.fillRect(at(r.start), 0, Math.max(1, at(r.end) - at(r.start)), height)
    }
    ctx.globalAlpha = 1

    if (selection && duration) {
      const [s, e] = selection
      ctx.globalAlpha = 0.6
      ctx.fillStyle = dim
      if (shadeInside) ctx.fillRect(at(s), 0, at(e) - at(s), height)
      else {
        ctx.fillRect(0, 0, at(s), height)
        ctx.fillRect(at(e), 0, width - at(e), height)
      }
      ctx.globalAlpha = 1
    }

    ctx.fillStyle = warn
    for (const m of marks ?? []) ctx.fillRect(Math.round(at(m)), 0, 1, height)

    if (playhead !== undefined && duration) {
      ctx.fillStyle = cssColor('--foreground', '#dce9f7')
      ctx.fillRect(Math.round(at(playhead)), 0, 1, height)
    }
  }, [outline, width, height, selection, shadeInside, shaded, marks, playhead, duration])

  const timeAt = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect || !duration) return 0
    return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration))
  }

  const move = (which: 0 | 1, t: number) => {
    if (!selection || !onSelectionChange) return
    const [s, e] = selection
    const gap = Math.min(minLength, duration)
    if (which === 0) onSelectionChange([Math.max(0, Math.min(t, e - gap)), e])
    else onSelectionChange([s, Math.min(duration, Math.max(t, s + gap))])
  }

  const handle = (which: 0 | 1) => {
    const value = selection?.[which] ?? 0
    return (
      <div
        role="slider"
        tabIndex={0}
        aria-label={which === 0 ? 'Start' : 'End'}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={Math.round(value * 10) / 10}
        aria-valuetext={formatStamp(value)}
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(which, timeAt(e.clientX))
        }}
        onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
          const step = e.shiftKey ? 1 : 0.1
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') move(which, value - step)
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') move(which, value + step)
          else if (e.key === 'Home') move(which, 0)
          else if (e.key === 'End') move(which, duration)
          else return
          e.preventDefault()
        }}
        style={{ left: `${duration ? (value / duration) * 100 : which * 100}%` }}
        className="group absolute top-0 bottom-0 z-10 w-4 -translate-x-1/2 cursor-ew-resize touch-none outline-none"
      >
        <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-primary group-focus-visible:bg-foreground" />
        <div
          className={cn(
            'absolute left-1/2 h-3 w-3 -translate-x-1/2 border border-primary bg-background group-focus-visible:border-foreground',
            which === 0 ? 'top-0' : 'bottom-0',
          )}
        />
      </div>
    )
  }

  return (
    <div
      ref={box}
      className={cn('relative w-full select-none', onSeek && 'cursor-pointer', className)}
      style={{ height }}
      onPointerDown={(e) => onSeek?.(timeAt(e.clientX))}
    >
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={pcm ? `Waveform, ${formatStamp(duration)} long` : 'Waveform'}
      />
      {selection && onSelectionChange && duration > 0 && (
        <>
          {handle(0)}
          {handle(1)}
        </>
      )}
    </div>
  )
}
