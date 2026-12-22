import { crc32 } from '@/ops/files/crc32'
import type { OutputFile, Progress } from '@/ops/types'
import { keepGood } from '@/ops/batch'

/**
 * The print resolution written inside a JPEG or PNG, changed without touching
 * the picture: only the few bytes that state the density are rewritten, and
 * every byte of compressed image data is copied across as it was.
 *
 * JPEG keeps it in the JFIF APP0 segment (and often again in EXIF IFD0 as
 * XResolution/YResolution); PNG keeps it in the pHYs chunk, in pixels per
 * metre.
 */

export class DpiError extends Error {}

export const MAX_DPI = 65535

export type DpiFormat = 'jpeg' | 'png'

export interface DpiReading {
  format: DpiFormat
  /** undefined when the file states no density in real units */
  x?: number
  y?: number
  /** where the figure came from */
  source?: 'jfif' | 'exif' | 'phys'
}

const INCH = 0.0254

export function formatOf(bytes: Uint8Array): DpiFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg'
  if (PNG_SIG.every((b, i) => bytes[i] === b)) return 'png'
  return null
}

function checkDpi(dpi: number): number {
  const n = Math.round(dpi)
  if (!Number.isFinite(dpi) || n < 1 || n > MAX_DPI) {
    throw new DpiError(`DPI must be a whole number from 1 to ${MAX_DPI}`)
  }
  return n
}

const round1 = (v: number) => Math.round(v * 10) / 10

/* --------------------------------------------------------------- JPEG */

interface Segment {
  marker: number
  /** index of the 0xFF that starts the segment */
  start: number
  /** index just past the segment */
  end: number
}

/** The marker segments before the image data (stops at SOS). */
function jpegSegments(b: Uint8Array): Segment[] {
  const out: Segment[] = []
  let i = 2
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new DpiError('This JPEG is damaged: a marker is missing')
    const marker = b[i + 1]
    if (marker === 0xff) {
      i++ // fill byte
      continue
    }
    if (marker === 0xd9 || marker === 0xda) break // EOI, or the start of the scan
    if (marker >= 0xd0 && marker <= 0xd7) {
      i += 2
      continue
    }
    const length = (b[i + 2] << 8) | b[i + 3]
    if (length < 2 || i + 2 + length > b.length)
      throw new DpiError('This JPEG is damaged: a segment runs past the end')
    out.push({ marker, start: i, end: i + 2 + length })
    i += 2 + length
  }
  return out
}

const isJfif = (b: Uint8Array, s: Segment) =>
  s.marker === 0xe0 &&
  s.end - s.start >= 18 &&
  b[s.start + 4] === 0x4a && // J
  b[s.start + 5] === 0x46 && // F
  b[s.start + 6] === 0x49 && // I
  b[s.start + 7] === 0x46 && // F
  b[s.start + 8] === 0

const isExif = (b: Uint8Array, s: Segment) =>
  s.marker === 0xe1 &&
  s.end - s.start >= 18 &&
  String.fromCharCode(...b.subarray(s.start + 4, s.start + 8)) === 'Exif' &&
  b[s.start + 8] === 0 &&
  b[s.start + 9] === 0

/** Offsets of the JFIF density fields: units byte, then X and Y as 16-bit big-endian. */
const JFIF_UNITS = 11
const JFIF_X = 12
const JFIF_Y = 14

function readJfif(b: Uint8Array, s: Segment): { x: number; y: number } | undefined {
  const units = b[s.start + JFIF_UNITS]
  const x = (b[s.start + JFIF_X] << 8) | b[s.start + JFIF_X + 1]
  const y = (b[s.start + JFIF_Y] << 8) | b[s.start + JFIF_Y + 1]
  if (!x || !y) return undefined
  if (units === 1) return { x, y }
  if (units === 2) return { x: round1(x * 2.54), y: round1(y * 2.54) }
  return undefined // 0: an aspect ratio, no real size
}

interface ExifResolution {
  little: boolean
  /** absolute offsets of the 8-byte RATIONAL values */
  xAt?: number
  yAt?: number
  /** absolute offset of the inline SHORT ResolutionUnit value */
  unitAt?: number
}

/** IFD0's resolution tags, if they are where they are normally kept. */
function exifResolution(b: Uint8Array, s: Segment): ExifResolution | undefined {
  const tiff = s.start + 10
  const end = s.end
  if (tiff + 8 > end) return undefined
  const order = String.fromCharCode(b[tiff], b[tiff + 1])
  if (order !== 'II' && order !== 'MM') return undefined
  const little = order === 'II'
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const u16 = (at: number) => view.getUint16(at, little)
  const u32 = (at: number) => view.getUint32(at, little)
  if (u16(tiff + 2) !== 42) return undefined
  const ifd = tiff + u32(tiff + 4)
  if (ifd + 2 > end) return undefined
  const count = u16(ifd)
  const found: ExifResolution = { little }
  for (let n = 0; n < count; n++) {
    const e = ifd + 2 + n * 12
    if (e + 12 > end) break
    const tag = u16(e)
    const type = u16(e + 2)
    const items = u32(e + 4)
    if ((tag === 0x011a || tag === 0x011b) && type === 5 && items === 1) {
      const at = tiff + u32(e + 8)
      if (at + 8 > end) continue
      if (tag === 0x011a) found.xAt = at
      else found.yAt = at
    } else if (tag === 0x0128 && type === 3 && items === 1) {
      found.unitAt = e + 8
    }
  }
  return found
}

function readExifDpi(b: Uint8Array, s: Segment): { x: number; y: number } | undefined {
  const r = exifResolution(b, s)
  if (!r || r.xAt === undefined || r.yAt === undefined) return undefined
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const rational = (at: number) => {
    const den = view.getUint32(at + 4, r.little)
    return den ? view.getUint32(at, r.little) / den : 0
  }
  // ResolutionUnit: 2 inches (the default when absent), 3 centimetres
  const unit = r.unitAt === undefined ? 2 : view.getUint16(r.unitAt, r.little)
  const factor = unit === 3 ? 2.54 : unit === 2 ? 1 : 0
  const x = rational(r.xAt) * factor
  const y = rational(r.yAt) * factor
  return x && y ? { x: round1(x), y: round1(y) } : undefined
}

function readJpegDpi(b: Uint8Array): DpiReading {
  const segments = jpegSegments(b)
  const jfif = segments.find((s) => isJfif(b, s))
  const fromJfif = jfif && readJfif(b, jfif)
  if (fromJfif) return { format: 'jpeg', ...fromJfif, source: 'jfif' }
  const exif = segments.find((s) => isExif(b, s))
  const fromExif = exif && readExifDpi(b, exif)
  if (fromExif) return { format: 'jpeg', ...fromExif, source: 'exif' }
  return { format: 'jpeg' }
}

export interface DpiWrite {
  bytes: Uint8Array
  /** what was done, for the result note */
  changes: string[]
}

function setJpegDpi(b: Uint8Array, dpi: number): DpiWrite {
  const segments = jpegSegments(b)
  const changes: string[] = []
  const jfif = segments.find((s) => isJfif(b, s))

  let out: Uint8Array
  if (jfif) {
    out = new Uint8Array(b)
    out[jfif.start + JFIF_UNITS] = 1
    out[jfif.start + JFIF_X] = dpi >> 8
    out[jfif.start + JFIF_X + 1] = dpi & 0xff
    out[jfif.start + JFIF_Y] = dpi >> 8
    out[jfif.start + JFIF_Y + 1] = dpi & 0xff
    changes.push('JFIF density updated')
  } else {
    // JFIF 1.01 APP0, 16 bytes long, no thumbnail, straight after SOI
    const app0 = new Uint8Array([
      0xff,
      0xe0,
      0x00,
      0x10,
      0x4a,
      0x46,
      0x49,
      0x46,
      0x00,
      0x01,
      0x01,
      0x01,
      dpi >> 8,
      dpi & 0xff,
      dpi >> 8,
      dpi & 0xff,
      0x00,
      0x00,
    ])
    out = new Uint8Array(b.length + app0.length)
    out.set(b.subarray(0, 2), 0)
    out.set(app0, 2)
    out.set(b.subarray(2), 2 + app0.length)
    changes.push('JFIF header added')
  }

  // EXIF says it again; leaving the old figure there would contradict the new one
  const shift = jfif ? 0 : 18
  const exif = segments.find((s) => isExif(b, s))
  if (exif) {
    const moved = { ...exif, start: exif.start + shift, end: exif.end + shift }
    const r = exifResolution(out, moved)
    if (r && r.xAt !== undefined && r.yAt !== undefined) {
      const view = new DataView(out.buffer, out.byteOffset, out.byteLength)
      for (const at of [r.xAt, r.yAt]) {
        view.setUint32(at, dpi, r.little)
        view.setUint32(at + 4, 1, r.little)
      }
      if (r.unitAt !== undefined) view.setUint16(r.unitAt, 2, r.little)
      changes.push('EXIF resolution updated')
    } else {
      changes.push('EXIF has no resolution tags to update')
    }
  }
  return { bytes: out, changes }
}

/* ---------------------------------------------------------------- PNG */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

interface Chunk {
  type: string
  start: number
  /** index of the chunk data */
  data: number
  length: number
  end: number
}

function pngChunks(b: Uint8Array): Chunk[] {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: Chunk[] = []
  let i = 8
  while (i + 12 <= b.length) {
    const length = view.getUint32(i)
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8))
    const end = i + 12 + length
    if (end > b.length) throw new DpiError('This PNG is damaged: a chunk runs past the end')
    out.push({ type, start: i, data: i + 8, length, end })
    i = end
    if (type === 'IEND') break
  }
  return out
}

export function pixelsPerMetre(dpi: number): number {
  return Math.round(dpi / INCH)
}

/** A complete pHYs chunk: length, type, 9 data bytes, CRC over type and data. */
export function physChunk(dpi: number): Uint8Array {
  const ppm = pixelsPerMetre(dpi)
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, 9)
  chunk.set([0x70, 0x48, 0x59, 0x73], 4) // pHYs
  view.setUint32(8, ppm)
  view.setUint32(12, ppm)
  chunk[16] = 1 // unit: metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  return chunk
}

function readPngDpi(b: Uint8Array): DpiReading {
  const phys = pngChunks(b).find((c) => c.type === 'pHYs')
  if (!phys || phys.length !== 9) return { format: 'png' }
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b[phys.data + 8] !== 1) return { format: 'png' } // unit unknown: aspect ratio only
  const x = view.getUint32(phys.data) * INCH
  const y = view.getUint32(phys.data + 4) * INCH
  return { format: 'png', x: round1(x), y: round1(y), source: 'phys' }
}

function setPngDpi(b: Uint8Array, dpi: number): DpiWrite {
  const chunks = pngChunks(b)
  const idat = chunks.find((c) => c.type === 'IDAT')
  if (!idat) throw new DpiError('This PNG has no image data')
  const old = chunks.filter((c) => c.type === 'pHYs')
  const fresh = physChunk(dpi)

  // drop every pHYs (a valid file has one at most) and put the new one before IDAT
  const parts: Uint8Array[] = [b.subarray(0, 8)]
  for (const c of chunks) {
    if (c.type === 'pHYs') continue
    if (c === idat) parts.push(fresh)
    parts.push(b.subarray(c.start, c.end))
  }
  const last = chunks.at(-1)
  if (last && last.end < b.length) parts.push(b.subarray(last.end)) // anything trailing, kept as is
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return { bytes: out, changes: [old.length ? 'pHYs replaced' : 'pHYs added'] }
}

/* --------------------------------------------------------------- both */

export function readDpi(bytes: Uint8Array): DpiReading {
  const format = formatOf(bytes)
  if (format === 'jpeg') return readJpegDpi(bytes)
  if (format === 'png') return readPngDpi(bytes)
  throw new DpiError('Only JPEG and PNG files carry a DPI this tool can set')
}

export function setDpi(bytes: Uint8Array, dpi: number): DpiWrite {
  const n = checkDpi(dpi)
  const format = formatOf(bytes)
  if (format === 'jpeg') return setJpegDpi(bytes, n)
  if (format === 'png') return setPngDpi(bytes, n)
  throw new DpiError('Only JPEG and PNG files carry a DPI this tool can set')
}

export function describeDpi(r: DpiReading): string {
  if (r.x === undefined || r.y === undefined) return 'no DPI set'
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
  return r.x === r.y ? `${fmt(r.x)} dpi` : `${fmt(r.x)}×${fmt(r.y)} dpi`
}

/** `photo.jpg` → `photo-300dpi.jpg`, keeping the original extension. */
export function dpiFileName(name: string, dpi: number): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  return `${base}-${Math.round(dpi)}dpi${ext}`
}

/* -------------------------------------------------------------- files */

export async function readFileDpi(file: Blob): Promise<DpiReading> {
  // the density sits in the first segments or chunks; a few hundred KB is plenty
  return readDpi(new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer()))
}

export async function setFilesDpi(
  files: File[],
  dpi: number,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  const settled: PromiseSettledResult<OutputFile>[] = []
  for (const [i, file] of files.entries()) {
    onProgress?.(i, files.length, file.name)
    const bytes = new Uint8Array(await file.arrayBuffer())
    try {
      const before = readDpi(bytes)
      const written = setDpi(bytes, dpi)
      const type = written.bytes[0] === 0xff ? 'image/jpeg' : 'image/png'
      settled.push({
        status: 'fulfilled',
        value: {
          file: new File([written.bytes as Uint8Array<ArrayBuffer>], dpiFileName(file.name, dpi), {
            type,
          }),
          sourceName: file.name,
          sourceSize: file.size,
          note: `was ${describeDpi(before)} · ${written.changes.join(', ')}`,
        },
      })
    } catch {
      // one bad file should not cost the rest of the batch; it is left out of
      // the results (and the zip) and named in a warning instead
      settled.push({ status: 'rejected', reason: new DpiError('not a readable JPEG or PNG') })
    }
  }
  onProgress?.(files.length, files.length, 'Done')
  return keepGood(files, settled)
}
