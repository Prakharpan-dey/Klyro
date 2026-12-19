import type { Peaks } from './edit'

/**
 * A waveform as a picture: bars, or a filled outline. The same geometry feeds
 * the SVG writer and the canvas, so the PNG and the SVG of one file match.
 */

export type WaveStyle = 'bars' | 'line'

export interface WaveformImage {
  width: number
  height: number
  style: WaveStyle
  /** #rrggbb */
  color: string
  /** #rrggbb, or null for a transparent background */
  background: string | null
  /** bar width and the gap after it, in pixels; bars only */
  bar?: number
  gap?: number
}

const HEX = /^#[0-9a-f]{6}$/i

/** Only plain hex colours go into the SVG, so nothing typed can end up as markup. */
export function safeColor(value: string | null | undefined, fallback: string): string {
  return value && HEX.test(value) ? value : fallback
}

/**
 * Scales the peaks so the loudest one fills the height. A picture of a quiet
 * recording is still meant to look like a waveform, not a flat line.
 */
export function fitPeaks(peaks: Peaks): Peaks {
  let loudest = 0
  for (let i = 0; i < peaks.max.length; i++) {
    loudest = Math.max(loudest, peaks.max[i], -peaks.min[i])
  }
  if (loudest === 0) return peaks
  const scale = 1 / loudest
  return { min: peaks.min.map((v) => v * scale), max: peaks.max.map((v) => v * scale) }
}

/** How many peak buckets the image needs: one per bar, or one per pixel for the outline. */
export function bucketsFor(image: WaveformImage): number {
  if (image.style === 'line') return Math.max(2, Math.round(image.width))
  const bar = Math.max(1, image.bar ?? 3)
  const gap = Math.max(0, image.gap ?? 2)
  return Math.max(1, Math.floor((image.width + gap) / (bar + gap)))
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const round = (n: number) => Math.round(n * 100) / 100

/** Bars centred on the middle line, each as tall as the louder side of its bucket. */
export function barRects(peaks: Peaks, image: WaveformImage): Rect[] {
  const bar = Math.max(1, image.bar ?? 3)
  const gap = Math.max(0, image.gap ?? 2)
  const count = peaks.max.length
  // spread whatever is left over evenly, so the last bar meets the right edge
  const used = count * bar + (count - 1) * gap
  const offset = Math.max(0, (image.width - used) / 2)
  return Array.from({ length: count }, (_, i) => {
    const amp = Math.min(1, Math.max(Math.abs(peaks.min[i]), Math.abs(peaks.max[i])))
    // a silent stretch still shows as a hairline, so the length of the file reads
    const h = Math.max(1, amp * image.height)
    return {
      x: round(offset + i * (bar + gap)),
      y: round((image.height - h) / 2),
      w: bar,
      h: round(h),
    }
  })
}

/** The outline: along the highs left to right, back along the lows. */
export function outlinePoints(peaks: Peaks, image: WaveformImage): [number, number][] {
  const count = peaks.max.length
  const mid = image.height / 2
  const x = (i: number) => round(count > 1 ? (i / (count - 1)) * image.width : 0)
  const top = Array.from({ length: count }, (_, i): [number, number] => [
    x(i),
    round(mid - Math.min(1, peaks.max[i]) * mid),
  ])
  const bottom = Array.from({ length: count }, (_, k): [number, number] => {
    const i = count - 1 - k
    // a hair below the line even when silent, so the shape never collapses
    return [x(i), round(Math.max(mid + 0.5, mid - Math.max(-1, peaks.min[i]) * mid))]
  })
  return [...top, ...bottom]
}

export function waveformSvg(peaks: Peaks, image: WaveformImage): string {
  const color = safeColor(image.color, '#4db8ff')
  const w = Math.round(image.width)
  const h = Math.round(image.height)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  ]
  if (image.background) {
    parts.push(
      `<rect width="${w}" height="${h}" fill="${safeColor(image.background, '#000000')}"/>`,
    )
  }
  if (image.style === 'bars') {
    parts.push(`<g fill="${color}">`)
    for (const r of barRects(peaks, image)) {
      parts.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`)
    }
    parts.push('</g>')
  } else {
    const d = outlinePoints(peaks, image)
      .map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`)
      .join('')
    parts.push(`<path d="${d}Z" fill="${color}"/>`)
  }
  parts.push('</svg>')
  return parts.join('')
}

/** Draws onto a canvas already sized to the image. */
export function drawWaveform(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  peaks: Peaks,
  image: WaveformImage,
) {
  ctx.clearRect(0, 0, image.width, image.height)
  if (image.background) {
    ctx.fillStyle = safeColor(image.background, '#000000')
    ctx.fillRect(0, 0, image.width, image.height)
  }
  ctx.fillStyle = safeColor(image.color, '#4db8ff')
  if (image.style === 'bars') {
    for (const r of barRects(peaks, image)) ctx.fillRect(r.x, r.y, r.w, r.h)
    return
  }
  ctx.beginPath()
  outlinePoints(peaks, image).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
  ctx.fill()
}

export async function waveformPng(peaks: Peaks, image: WaveformImage): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width)
  canvas.height = Math.round(image.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot draw images here')
  drawWaveform(ctx, peaks, image)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('The image came back empty')
  return blob
}
