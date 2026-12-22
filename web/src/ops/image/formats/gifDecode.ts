import type { Raster } from '../engine/pixels'

/**
 * A small GIF reader, written for this site rather than pulled in.
 *
 * GIF stores each frame as a patch: a rectangle somewhere on the canvas, with
 * its own or the shared colour table, maybe one colour marked see-through,
 * maybe rows stored out of order (interlaced), and an instruction for what to
 * do with the patch once the next frame arrives. Saving a frame as a picture
 * means replaying all of that, so every frame here comes out as the full
 * picture a viewer would show at that moment, not the raw patch.
 *
 * "Restore to background" clears to transparent, as every current browser
 * does, rather than painting the background colour the file names.
 */

export class GifDecodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GifDecodeError'
  }
}

const NOT_GIF =
  'This file is not a GIF. Only animated or still .gif files can be split into frames.'
const TRUNCATED =
  'This GIF is cut short: the file ends partway through a frame. Download it again and retry.'
const CORRUPT = 'This GIF is damaged and its frames cannot be read.'

/** Frames are kept whole in memory, so a picture past this many pixels is refused. */
export const MAX_GIF_PIXELS = 40_000_000

export type Disposal = 'none' | 'keep' | 'background' | 'previous'

export interface GifFrame {
  /** the full picture as shown at this frame, canvas sized */
  image: Raster
  /** how long it stays up, in milliseconds, as stored (GIF counts hundredths) */
  delay: number
  index: number
  disposal: Disposal
}

export interface GifInfo {
  width: number
  height: number
  frameCount: number
  /** stored delays, one per frame, milliseconds */
  delays: number[]
  /** total of the stored delays */
  duration: number
  /** times the animation repeats after the first play; 0 forever, undefined when not set */
  loops?: number
}

export interface DecodedGif extends GifInfo {
  frames: GifFrame[]
}

export function isGif(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false
  const sig = String.fromCharCode(...bytes.subarray(0, 6))
  return sig === 'GIF87a' || sig === 'GIF89a'
}

const DISPOSALS: Disposal[] = ['none', 'keep', 'background', 'previous']

interface Control {
  delay: number
  disposal: Disposal
  transparent: number
}

interface ImageBlock {
  left: number
  top: number
  width: number
  height: number
  interlaced: boolean
  /** RGB triples; null means the file gave neither a local nor a global table */
  palette: Uint8Array | null
  minCodeSize: number
  /** where the LZW sub-blocks start, and the total data length across them */
  dataStart: number
  dataLength: number
  control: Control
}

interface Parsed {
  width: number
  height: number
  loops?: number
  images: ImageBlock[]
}

/**
 * Walks the block structure once without decompressing anything, so the frame
 * count and timing come back almost at once even for a large file.
 */
function parse(bytes: Uint8Array): Parsed {
  if (!isGif(bytes)) throw new GifDecodeError(NOT_GIF)
  let pos = 6
  const need = (n: number) => {
    if (pos + n > bytes.length) throw new GifDecodeError(TRUNCATED)
  }
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8)

  need(7)
  const width = u16(pos)
  const height = u16(pos + 2)
  const packed = bytes[pos + 4]
  pos += 7
  if (!width || !height) throw new GifDecodeError(CORRUPT)
  if (width * height > MAX_GIF_PIXELS) {
    throw new GifDecodeError(
      `This GIF is ${width}×${height}, too large to unpack in a browser tab.`,
    )
  }

  let global: Uint8Array | null = null
  if (packed & 0x80) {
    const size = 3 * (2 << (packed & 7))
    need(size)
    global = bytes.subarray(pos, pos + size)
    pos += size
  }

  /** skips a run of sub-blocks; returns the total payload length */
  const skipBlocks = () => {
    let total = 0
    for (;;) {
      need(1)
      const len = bytes[pos++]
      if (len === 0) return total
      need(len)
      pos += len
      total += len
    }
  }

  const images: ImageBlock[] = []
  let loops: number | undefined
  let control: Control = { delay: 0, disposal: 'none', transparent: -1 }

  while (pos < bytes.length) {
    const introducer = bytes[pos++]
    if (introducer === 0x3b) break
    if (introducer === 0x21) {
      need(1)
      const label = bytes[pos++]
      if (label === 0xf9) {
        need(1)
        const size = bytes[pos]
        need(size + 1)
        if (size >= 4) {
          const flags = bytes[pos + 1]
          control = {
            disposal: DISPOSALS[(flags >> 2) & 7] ?? 'none',
            delay: u16(pos + 2) * 10,
            transparent: flags & 1 ? bytes[pos + 4] : -1,
          }
        }
        pos += size + 1
        skipBlocks()
      } else if (label === 0xff) {
        need(1)
        const size = bytes[pos]
        need(size + 1)
        const id = String.fromCharCode(...bytes.subarray(pos + 1, pos + 1 + size))
        pos += size + 1
        // NETSCAPE2.0 (and the identical ANIMEXTS1.0): sub-block 1 holds the loop count
        if ((id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') && pos + 4 <= bytes.length) {
          if (bytes[pos] >= 3 && bytes[pos + 1] === 1) loops = u16(pos + 2)
        }
        skipBlocks()
      } else {
        skipBlocks()
      }
    } else if (introducer === 0x2c) {
      need(9)
      const block = {
        left: u16(pos),
        top: u16(pos + 2),
        width: u16(pos + 4),
        height: u16(pos + 6),
      }
      const flags = bytes[pos + 8]
      pos += 9
      let palette = global
      if (flags & 0x80) {
        const size = 3 * (2 << (flags & 7))
        need(size)
        palette = bytes.subarray(pos, pos + size)
        pos += size
      }
      need(1)
      const minCodeSize = bytes[pos++]
      if (minCodeSize < 1 || minCodeSize > 11) throw new GifDecodeError(CORRUPT)
      const dataStart = pos
      const dataLength = skipBlocks()
      images.push({
        ...block,
        interlaced: Boolean(flags & 0x40),
        palette,
        minCodeSize,
        dataStart,
        dataLength,
        control,
      })
      // a control block applies to the one image after it
      control = { delay: 0, disposal: 'none', transparent: -1 }
    } else if (images.length) {
      // junk after the last frame: plenty of encoders leave some, browsers ignore it
      break
    } else {
      throw new GifDecodeError(CORRUPT)
    }
  }

  if (!images.length) throw new GifDecodeError('This GIF has no frames in it.')
  return { width, height, loops, images }
}

/** Frame count, size and timing, without decoding any pixels. */
export function readGifInfo(bytes: Uint8Array): GifInfo {
  const { width, height, loops, images } = parse(bytes)
  const delays = images.map((im) => im.control.delay)
  return {
    width,
    height,
    loops,
    frameCount: images.length,
    delays,
    duration: delays.reduce((a, b) => a + b, 0),
  }
}

/** Joins an image's sub-blocks into one run of LZW bytes. */
function gather(bytes: Uint8Array, block: ImageBlock): Uint8Array {
  const out = new Uint8Array(block.dataLength)
  let pos = block.dataStart
  let at = 0
  for (;;) {
    const len = bytes[pos++]
    if (!len) break
    out.set(bytes.subarray(pos, pos + len), at)
    at += len
    pos += len
  }
  return out
}

/**
 * Variable-width LZW as GIF uses it: codes start one bit wider than the
 * minimum code size, grow to at most 12 bits, and a clear code resets the
 * table. Returns colour indices; pixels the data never reaches stay at -1,
 * which leaves them untouched, as browsers do with a short frame.
 */
export function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): Int16Array {
  const out = new Int16Array(pixelCount).fill(-1)
  const clear = 1 << minCodeSize
  const end = clear + 1
  const prefix = new Int16Array(4096)
  const suffix = new Uint8Array(4096)
  const stack = new Uint8Array(4097)

  let codeSize = minCodeSize + 1
  let mask = (1 << codeSize) - 1
  let next = clear + 2
  let old = -1
  let first = 0
  let datum = 0
  let bits = 0
  let written = 0

  for (let i = 0; i < data.length && written < pixelCount; i++) {
    datum |= data[i] << bits
    bits += 8
    while (bits >= codeSize && written < pixelCount) {
      let code = datum & mask
      datum >>>= codeSize
      bits -= codeSize

      if (code === clear) {
        codeSize = minCodeSize + 1
        mask = (1 << codeSize) - 1
        next = clear + 2
        old = -1
        continue
      }
      if (code === end) return out
      if (old === -1) {
        if (code >= clear) throw new GifDecodeError(CORRUPT)
        out[written++] = code
        old = first = code
        continue
      }

      const incoming = code
      let sp = 0
      if (code >= next) {
        // the one code the decoder may not know yet: old's string plus its own first byte
        if (code > next) throw new GifDecodeError(CORRUPT)
        stack[sp++] = first
        code = old
      }
      while (code > end) {
        stack[sp++] = suffix[code]
        code = prefix[code]
      }
      if (code >= clear) throw new GifDecodeError(CORRUPT)
      first = code
      stack[sp++] = first
      while (sp > 0 && written < pixelCount) out[written++] = stack[--sp]

      if (next < 4096) {
        prefix[next] = old
        suffix[next] = first
        next++
        if ((next & mask) === 0 && next < 4096) {
          codeSize++
          mask = (1 << codeSize) - 1
        }
      }
      old = incoming
    }
  }
  return out
}

/** Stored row → picture row for an interlaced image: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1. */
export function interlaceRows(height: number): number[] {
  const rows: number[] = []
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ]) {
    for (let y = start; y < height; y += step) rows.push(y)
  }
  return rows
}

/**
 * Frames one at a time, each the full composited picture, so a caller can
 * write them out without holding every frame in memory at once.
 */
export function* gifFrames(bytes: Uint8Array): Generator<GifFrame> {
  const { width, height, images } = parse(bytes)
  const canvas = new Uint8ClampedArray(width * height * 4)
  let pending: { disposal: Disposal; block: ImageBlock; saved: Uint8ClampedArray | null } | null =
    null

  for (const [index, block] of images.entries()) {
    // undo the last frame the way it asked to be undone
    if (pending?.disposal === 'background') {
      const { left, top } = pending.block
      const x1 = Math.min(width, left + pending.block.width)
      const y1 = Math.min(height, top + pending.block.height)
      for (let y = top; y < y1; y++) canvas.fill(0, (y * width + left) * 4, (y * width + x1) * 4)
    } else if (pending?.disposal === 'previous' && pending.saved) {
      canvas.set(pending.saved)
    }

    const { control } = block
    const saved = control.disposal === 'previous' ? new Uint8ClampedArray(canvas) : null

    const indices = lzwDecode(gather(bytes, block), block.minCodeSize, block.width * block.height)
    const rows = block.interlaced ? interlaceRows(block.height) : null
    const palette = block.palette
    const colours = palette ? palette.length / 3 : 0
    for (let r = 0; r < block.height; r++) {
      const y = block.top + (rows ? rows[r] : r)
      if (y >= height) continue
      for (let c = 0; c < block.width; c++) {
        const x = block.left + c
        if (x >= width) break
        const idx = indices[r * block.width + c]
        if (idx < 0 || idx === control.transparent) continue
        const o = (y * width + x) * 4
        if (idx < colours && palette) {
          canvas[o] = palette[idx * 3]
          canvas[o + 1] = palette[idx * 3 + 1]
          canvas[o + 2] = palette[idx * 3 + 2]
        } else {
          // an index past the table, or no table at all: black, as browsers draw it
          canvas[o] = canvas[o + 1] = canvas[o + 2] = 0
        }
        canvas[o + 3] = 255
      }
    }

    yield {
      image: { data: new Uint8ClampedArray(canvas), width, height },
      delay: control.delay,
      index,
      disposal: control.disposal,
    }
    pending = { disposal: control.disposal, block, saved }
  }
}

/** Every frame at once; fine for small files and tests, the tool streams instead. */
export function decodeGif(bytes: Uint8Array): DecodedGif {
  const info = readGifInfo(bytes)
  return { ...info, frames: [...gifFrames(bytes)] }
}
