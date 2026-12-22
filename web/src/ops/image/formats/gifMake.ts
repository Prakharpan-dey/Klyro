import type { Raster } from '../engine/pixels'

/**
 * The arithmetic behind GIF Maker, kept apart from the canvas so it can be
 * tested in node: how big the animation is, where each picture sits in it,
 * how a delay or a frame rate becomes the hundredths of a second GIF stores,
 * and how "play three times" becomes the loop field.
 */

export interface Size {
  width: number
  height: number
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** GIF stores delays in hundredths; browsers play anything under 20 ms at 100 ms. */
export const MIN_DELAY = 20
export const MAX_DELAY = 655_350
export const MAX_GIF_WIDTH = 1600
export const MAX_GIF_FRAMES = 300

/** A delay rounded to what GIF can store and browsers actually honour. */
export function storableDelay(ms: number): number {
  if (!Number.isFinite(ms)) return 100
  return Math.min(MAX_DELAY, Math.max(MIN_DELAY, Math.round(ms / 10) * 10))
}

export function fpsToDelay(fps: number): number {
  return storableDelay(1000 / Math.max(0.01, fps))
}

export function delayToFps(ms: number): number {
  return Math.round((1000 / storableDelay(ms)) * 100) / 100
}

/**
 * gifenc's `repeat` for "play this many times": GIF counts the repeats after
 * the first play, 0 means forever, and leaving the loop block out plays once.
 */
export function repeatFor(times: number | 'forever'): number {
  if (times === 'forever') return 0
  const n = Math.max(1, Math.round(times))
  if (n === 1) return -1
  return Math.min(0xffff, n - 1)
}

/** The animation's size: the first picture's shape at the chosen width. */
export function gifSize(first: Size, width: number): Size {
  const w = Math.max(1, Math.round(width))
  if (!first.width || !first.height) return { width: w, height: w }
  return { width: w, height: Math.max(1, Math.round((w * first.height) / first.width)) }
}

/** Where a picture sits inside the frame: as large as fits, centred, shape kept. */
export function fitBox(source: Size, frame: Size): Box {
  if (!source.width || !source.height) return { x: 0, y: 0, ...frame }
  const scale = Math.min(frame.width / source.width, frame.height / source.height)
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  return {
    x: Math.floor((frame.width - width) / 2),
    y: Math.floor((frame.height - height) / 2),
    width,
    height,
  }
}

/**
 * A rough size before encoding. Photos through a 256-colour palette and LZW
 * land near 0.6 bytes a pixel per frame; flat graphics come in far smaller.
 */
export function estimateGifBytes(size: Size, frames: number): number {
  return Math.round(size.width * size.height * frames * 0.6) + 800
}

export interface EncodeOptions {
  /** one delay for every frame, or one per frame, milliseconds */
  delay: number | number[]
  repeat: number
}

/**
 * Writes frames that are already the animation's size. Each frame gets its own
 * 256-colour palette, which keeps photos from banding when they differ a lot.
 * Frames may arrive one at a time, so a long animation is never all in memory.
 */
export async function encodeGif(
  frames: Iterable<Raster> | AsyncIterable<Raster>,
  options: EncodeOptions,
  onFrame?: (done: number) => void | Promise<void>,
): Promise<Uint8Array> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const gif = GIFEncoder()
  let size: { width: number; height: number } | null = null
  let i = 0
  for await (const frame of frames) {
    size ??= { width: frame.width, height: frame.height }
    if (frame.width !== size.width || frame.height !== size.height) {
      throw new Error('Every frame must be the same size before it is written.')
    }
    const palette = quantize(frame.data, 256)
    const delay = Array.isArray(options.delay) ? options.delay[i] : options.delay
    gif.writeFrame(applyPalette(frame.data, palette), size.width, size.height, {
      palette,
      delay: storableDelay(delay),
      repeat: options.repeat,
    })
    i++
    await onFrame?.(i)
  }
  if (!i) throw new Error('Add at least one picture to make a GIF.')
  gif.finish()
  return gif.bytes()
}
