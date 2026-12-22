import { describe, expect, it } from 'vitest'
import { GIFEncoder } from 'gifenc'
import {
  decodeGif,
  GifDecodeError,
  gifFrames,
  interlaceRows,
  isGif,
  lzwDecode,
  readGifInfo,
} from './gifDecode'
import type { Raster } from '../engine/pixels'

const RED = [255, 0, 0]
const GREEN = [0, 255, 0]
const BLUE = [0, 0, 255]
const WHITE = [255, 255, 255]
const PALETTE = [RED, GREEN, BLUE, WHITE]

function px(img: Raster, x: number, y: number): number[] {
  const i = (y * img.width + x) * 4
  return Array.from(img.data.subarray(i, i + 4))
}

function filled(n: number, value: number): Uint8Array {
  return new Uint8Array(n).fill(value)
}

/**
 * Four 4×4 frames through gifenc: solid red kept, a half-transparent blue
 * cleared to background, a single green pixel restored to previous, and a
 * last frame drawn on what "previous" brought back.
 */
interface FrameOptions {
  palette: number[][]
  delay: number
  repeat?: number
  transparent?: boolean
  transparentIndex?: number
  dispose: number
}

// gifenc takes transparentIndex, which the shared type file leaves out
function write(gif: ReturnType<typeof GIFEncoder>, index: Uint8Array, options: FrameOptions) {
  gif.writeFrame(index, 4, 4, options)
}

function animated(): Uint8Array {
  const gif = GIFEncoder()
  write(gif, filled(16, 0), { palette: PALETTE, delay: 100, repeat: 0, dispose: 1 })

  const half = new Uint8Array(16)
  for (let i = 0; i < 16; i++) half[i] = i % 4 < 2 ? 3 : 2
  write(gif, half, {
    palette: PALETTE,
    delay: 50,
    transparent: true,
    transparentIndex: 3,
    dispose: 2,
  })

  const dot = filled(16, 3)
  dot[0] = 1
  write(gif, dot, {
    palette: PALETTE,
    delay: 200,
    transparent: true,
    transparentIndex: 3,
    dispose: 3,
  })

  const corner = filled(16, 3)
  corner[15] = 0
  write(gif, corner, {
    palette: PALETTE,
    delay: 70,
    transparent: true,
    transparentIndex: 3,
    dispose: 0,
  })
  gif.finish()
  return gif.bytes()
}

describe('gif decoder on gifenc output', () => {
  const bytes = animated()

  it('reads the frame count, size, delays and loop without decoding', () => {
    const info = readGifInfo(bytes)
    expect(info.width).toBe(4)
    expect(info.height).toBe(4)
    expect(info.frameCount).toBe(4)
    expect(info.delays).toEqual([100, 50, 200, 70])
    expect(info.duration).toBe(420)
    expect(info.loops).toBe(0)
  })

  it('composites each frame with transparency and disposal', () => {
    const { frames } = decodeGif(bytes)
    expect(frames.map((f) => f.delay)).toEqual([100, 50, 200, 70])
    expect(frames.map((f) => f.disposal)).toEqual(['keep', 'background', 'previous', 'none'])

    // 1: solid red
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) expect(px(frames[0].image, x, y)).toEqual([...RED, 255])

    // 2: transparent left half shows the kept red, right half is blue
    for (let y = 0; y < 4; y++) {
      expect(px(frames[1].image, 0, y)).toEqual([...RED, 255])
      expect(px(frames[1].image, 1, y)).toEqual([...RED, 255])
      expect(px(frames[1].image, 2, y)).toEqual([...BLUE, 255])
      expect(px(frames[1].image, 3, y)).toEqual([...BLUE, 255])
    }

    // 3: frame 2 cleared to background (transparent), one green pixel on top
    expect(px(frames[2].image, 0, 0)).toEqual([...GREEN, 255])
    expect(px(frames[2].image, 3, 0)).toEqual([0, 0, 0, 0])
    expect(px(frames[2].image, 1, 2)).toEqual([0, 0, 0, 0])

    // 4: frame 3 restored to what was there before it, so the green is gone
    expect(px(frames[3].image, 0, 0)).toEqual([0, 0, 0, 0])
    expect(px(frames[3].image, 3, 3)).toEqual([...RED, 255])
    expect(px(frames[3].image, 2, 2)).toEqual([0, 0, 0, 0])
  })

  it('streams the same frames it returns all at once', () => {
    const streamed = [...gifFrames(bytes)]
    const whole = decodeGif(bytes).frames
    expect(streamed.length).toBe(whole.length)
    streamed.forEach((f, i) => expect(f.image.data).toEqual(whole[i].image.data))
  })

  it('decodes a larger frame whose codes grow past 9 bits', () => {
    const w = 64
    const h = 48
    const index = new Uint8Array(w * h)
    // a busy pattern so the code table fills and resets
    for (let i = 0; i < index.length; i++) index[i] = (i * 7 + (i >> 5) * 3) % 4
    const gif = GIFEncoder()
    gif.writeFrame(index, w, h, { palette: PALETTE, delay: 30 })
    gif.finish()
    const [frame] = decodeGif(gif.bytes()).frames
    for (let i = 0; i < index.length; i++) {
      const colour = PALETTE[index[i]]
      expect(Array.from(frame.image.data.subarray(i * 4, i * 4 + 3))).toEqual(colour)
    }
  })

  it('throws its own error for a file cut short', () => {
    const cut = bytes.subarray(0, Math.floor(bytes.length * 0.6))
    expect(() => decodeGif(cut)).toThrow(GifDecodeError)
    expect(() => decodeGif(cut)).toThrow(/cut short/)
    // cut inside the header
    expect(() => decodeGif(bytes.subarray(0, 9))).toThrow(GifDecodeError)
  })

  it('refuses something that is not a GIF', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    expect(isGif(png)).toBe(false)
    expect(() => decodeGif(png)).toThrow(/not a GIF/)
    expect(() => readGifInfo(new Uint8Array())).toThrow(GifDecodeError)
  })
})

/* ------------------------------------------------- hand-built GIFs */

interface RawFrame {
  left: number
  top: number
  width: number
  height: number
  /** colour indices in picture order; written interlaced when asked */
  indices: number[]
  interlaced?: boolean
  local?: number[][]
  transparent?: number
  disposal?: number
  delay?: number
}

/**
 * A plain LZW writer that only ever emits single-colour codes, mirroring the
 * decoder's table growth, so frames can sit at an offset, use a local table
 * or be interlaced, none of which gifenc writes.
 */
function lzw(indices: number[], minCodeSize: number): number[] {
  const clear = 1 << minCodeSize
  const out: number[] = []
  let acc = 0
  let bits = 0
  let size = minCodeSize + 1
  let next = clear + 2
  let fresh = true
  const emit = (code: number) => {
    acc |= code << bits
    bits += size
    while (bits >= 8) {
      out.push(acc & 0xff)
      acc >>>= 8
      bits -= 8
    }
  }
  emit(clear)
  for (const i of indices) {
    if (next >= 4094) {
      emit(clear)
      size = minCodeSize + 1
      next = clear + 2
      fresh = true
    }
    emit(i)
    if (fresh) {
      fresh = false
      continue
    }
    next++
    if (next === 1 << size && next < 4096) size++
  }
  emit(clear + 1)
  if (bits > 0) out.push(acc & 0xff)
  return out
}

function table(colours: number[][]): { bytes: number[]; bits: number } {
  let bits = 1
  while (1 << bits < colours.length) bits++
  const bytes: number[] = []
  for (let i = 0; i < 1 << bits; i++) bytes.push(...(colours[i] ?? [0, 0, 0]))
  return { bytes, bits }
}

function rawGif(width: number, height: number, global: number[][], frames: RawFrame[]): Uint8Array {
  const u16 = (n: number) => [n & 0xff, n >> 8]
  const g = table(global)
  const out: number[] = [...'GIF89a'].map((c) => c.charCodeAt(0))
  out.push(...u16(width), ...u16(height), 0x80 | (g.bits - 1), 0, 0, ...g.bytes)
  for (const f of frames) {
    const transparent = f.transparent ?? -1
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (transparent >= 0 ? 1 : 0))
    out.push(...u16((f.delay ?? 0) / 10), Math.max(0, transparent), 0)
    const local = f.local ? table(f.local) : null
    out.push(0x2c, ...u16(f.left), ...u16(f.top), ...u16(f.width), ...u16(f.height))
    out.push((local ? 0x80 | (local.bits - 1) : 0) | (f.interlaced ? 0x40 : 0))
    if (local) out.push(...local.bytes)
    const stored = f.interlaced
      ? interlaceRows(f.height).flatMap((y) => f.indices.slice(y * f.width, (y + 1) * f.width))
      : f.indices
    const minCodeSize = Math.max(2, local?.bits ?? g.bits)
    out.push(minCodeSize)
    const data = lzw(stored, minCodeSize)
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255)
      out.push(chunk.length, ...chunk)
    }
    out.push(0)
  }
  out.push(0x3b)
  return new Uint8Array(out)
}

describe('gif decoder on hand-built files', () => {
  it('orders interlaced rows back into place', () => {
    expect(interlaceRows(10)).toEqual([0, 8, 4, 2, 6, 1, 3, 5, 7, 9])
    const height = 11
    const indices: number[] = []
    for (let y = 0; y < height; y++) for (let x = 0; x < 3; x++) indices.push(y % 4)
    const bytes = rawGif(3, height, PALETTE, [
      { left: 0, top: 0, width: 3, height, indices, interlaced: true, delay: 40 },
    ])
    const [frame] = decodeGif(bytes).frames
    for (let y = 0; y < height; y++) expect(px(frame.image, 1, y)).toEqual([...PALETTE[y % 4], 255])
  })

  it('places an offset patch with its own colour table over the kept frame', () => {
    const local = [
      [10, 20, 30],
      [200, 100, 50],
    ]
    const bytes = rawGif(6, 5, PALETTE, [
      { left: 0, top: 0, width: 6, height: 5, indices: Array(30).fill(2), disposal: 1, delay: 100 },
      { left: 2, top: 1, width: 2, height: 3, indices: [1, 0, 0, 1, 1, 1], local, delay: 120 },
    ])
    const { frames } = decodeGif(bytes)
    expect(frames).toHaveLength(2)
    const second = frames[1].image
    expect(px(second, 0, 0)).toEqual([...BLUE, 255])
    expect(px(second, 2, 1)).toEqual([200, 100, 50, 255])
    expect(px(second, 3, 1)).toEqual([10, 20, 30, 255])
    expect(px(second, 3, 3)).toEqual([200, 100, 50, 255])
    expect(px(second, 4, 1)).toEqual([...BLUE, 255])
    expect(px(second, 2, 4)).toEqual([...BLUE, 255])
  })

  it('clears only the patch when it asks to restore the background', () => {
    const bytes = rawGif(4, 4, PALETTE, [
      { left: 0, top: 0, width: 4, height: 4, indices: Array(16).fill(3), disposal: 1 },
      { left: 1, top: 1, width: 2, height: 2, indices: [0, 0, 0, 0], disposal: 2 },
      { left: 0, top: 0, width: 1, height: 1, indices: [1] },
    ])
    const third = decodeGif(bytes).frames[2].image
    expect(px(third, 0, 0)).toEqual([...GREEN, 255])
    expect(px(third, 1, 1)).toEqual([0, 0, 0, 0])
    expect(px(third, 2, 2)).toEqual([0, 0, 0, 0])
    expect(px(third, 3, 3)).toEqual([...WHITE, 255])
  })

  it('decodes codes that run the table to 12 bits and reset', () => {
    const n = 5000
    const indices = Array.from({ length: n }, (_, i) => (i * 13) % 4)
    const out = lzwDecode(new Uint8Array(lzw(indices, 2)), 2, n)
    expect(Array.from(out)).toEqual(indices)
  })
})
