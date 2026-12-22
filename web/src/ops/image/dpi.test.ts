import { describe, expect, it } from 'vitest'
import { crc32 } from '@/ops/files/crc32'
import {
  describeDpi,
  dpiFileName,
  physChunk,
  pixelsPerMetre,
  readDpi,
  setDpi,
  setFilesDpi,
} from './dpi'

/* ---------------------------------------------------------- builders */

const concat = (...parts: (Uint8Array | number[])[]) => {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)))
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0))
  let at = 0
  for (const a of arrays) {
    out.set(a, at)
    at += a.length
  }
  return out
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const be16 = (n: number) => [n >> 8, n & 0xff]
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]

const SOI = [0xff, 0xd8]
const EOI = [0xff, 0xd9]
const jfifApp0 = (units: number, x: number, y: number) => [
  0xff,
  0xe0,
  0x00,
  0x10,
  ...ascii('JFIF'),
  0,
  1,
  2,
  units,
  ...be16(x),
  ...be16(y),
  0,
  0,
]
const DQT = [0xff, 0xdb, 0x00, 0x05, 0x00, 0x11, 0x22]
// start of scan, then entropy-coded bytes standing in for the picture
const SCAN = [0xff, 0xda, 0x00, 0x04, 0x01, 0x00, 0x13, 0x37, 0xff, 0x00, 0xab, 0xcd, 0xef]

/** APP1 Exif, big-endian TIFF, IFD0 with XResolution, YResolution and ResolutionUnit. */
function exifApp1(res: number, unit = 2) {
  const tiff = [
    ...ascii('MM'),
    0,
    42,
    ...be32(8),
    // IFD0: 3 entries
    0,
    3,
    ...be16(0x011a),
    ...be16(5),
    ...be32(1),
    ...be32(50),
    ...be16(0x011b),
    ...be16(5),
    ...be32(1),
    ...be32(58),
    ...be16(0x0128),
    ...be16(3),
    ...be32(1),
    ...be16(unit),
    0,
    0,
    ...be32(0), // no next IFD
    ...be32(res),
    ...be32(1), // at 50
    ...be32(res),
    ...be32(1), // at 58
  ]
  const body = [...ascii('Exif'), 0, 0, ...tiff]
  return [0xff, 0xe1, ...be16(body.length + 2), ...body]
}

const jpegJfif = (units = 1, x = 72, y = 72) => concat(SOI, jfifApp0(units, x, y), DQT, SCAN, EOI)
const jpegExifOnly = (res = 72) => concat(SOI, exifApp1(res), DQT, SCAN, EOI)
const jpegBare = () => concat(SOI, DQT, SCAN, EOI)

function pngChunk(type: string, data: number[]) {
  const td = new Uint8Array([...ascii(type), ...data])
  return concat(be32(data.length), td, be32(crc32(td)))
}
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const IHDR = pngChunk('IHDR', [...be32(2), ...be32(2), 8, 6, 0, 0, 0])
const IDAT = pngChunk('IDAT', [0x78, 0x9c, 1, 2, 3, 4, 5, 6, 7, 8])
const IEND = pngChunk('IEND', [])
const png = (...middle: Uint8Array[]) => concat(PNG_SIG, IHDR, ...middle, IDAT, IEND)
const phys = (ppm: number, unit = 1) => pngChunk('pHYs', [...be32(ppm), ...be32(ppm), unit])

/** Lists a PNG's chunks with their CRCs checked. */
function chunks(b: Uint8Array) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: { type: string; data: Uint8Array; crcOk: boolean; start: number }[] = []
  let i = 8
  while (i < b.length) {
    const len = view.getUint32(i)
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8))
    const crc = view.getUint32(i + 8 + len)
    out.push({
      type,
      data: b.subarray(i + 8, i + 8 + len),
      crcOk: crc === crc32(b.subarray(i + 4, i + 8 + len)),
      start: i,
    })
    i += 12 + len
  }
  return out
}

/** Positions where two equal-length arrays differ. */
const differing = (a: Uint8Array, b: Uint8Array) =>
  [...a].map((v, i) => (v === b[i] ? -1 : i)).filter((i) => i >= 0)

const tail = (b: Uint8Array, n: number) => [...b.subarray(b.length - n)]

/* ------------------------------------------------------------- JPEG */

describe('JPEG density', () => {
  it('reads JFIF in dots per inch and per centimetre', () => {
    expect(readDpi(jpegJfif(1, 300, 300))).toEqual({
      format: 'jpeg',
      x: 300,
      y: 300,
      source: 'jfif',
    })
    expect(readDpi(jpegJfif(2, 118, 118))).toMatchObject({ x: 299.7, y: 299.7 })
    // units 0 is only an aspect ratio
    expect(readDpi(jpegJfif(0, 1, 1))).toEqual({ format: 'jpeg' })
  })

  it('rewrites only the units and density bytes of an existing JFIF header', () => {
    const before = jpegJfif(0, 1, 1)
    const { bytes, changes } = setDpi(before, 300)
    expect(bytes.length).toBe(before.length)
    // units at 2+11, X at 2+12..13, Y at 2+14..15 (the APP0 starts after SOI)
    const changed = differing(before, bytes)
    expect(changed.every((i) => i >= 13 && i <= 17)).toBe(true)
    expect([...bytes.subarray(13, 18)]).toEqual([1, ...be16(300), ...be16(300)])
    expect(readDpi(bytes)).toMatchObject({ x: 300, y: 300, source: 'jfif' })
    expect(changes).toEqual(['JFIF density updated'])
  })

  it('adds a JFIF header right after SOI when there is none', () => {
    const before = jpegBare()
    const { bytes, changes } = setDpi(before, 150)
    expect(bytes.length).toBe(before.length + 18)
    expect([...bytes.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0])
    expect([...bytes.subarray(2, 20)]).toEqual([
      0xff,
      0xe0,
      0,
      16,
      ...ascii('JFIF'),
      0,
      1,
      1,
      1,
      ...be16(150),
      ...be16(150),
      0,
      0,
    ])
    // everything after the new segment is the old file, byte for byte
    expect(bytes.subarray(20)).toEqual(before.subarray(2))
    expect(readDpi(bytes)).toMatchObject({ x: 150, y: 150 })
    expect(changes).toEqual(['JFIF header added'])
  })

  it('leaves the scan data untouched', () => {
    for (const before of [jpegJfif(), jpegExifOnly(), jpegBare()]) {
      const { bytes } = setDpi(before, 600)
      expect(tail(bytes, SCAN.length + 2)).toEqual([...SCAN, ...EOI])
    }
  })

  it('falls back to EXIF when there is no JFIF, and updates both', () => {
    const before = jpegExifOnly(72)
    expect(readDpi(before)).toEqual({ format: 'jpeg', x: 72, y: 72, source: 'exif' })
    const { bytes, changes } = setDpi(before, 300)
    expect(changes).toEqual(['JFIF header added', 'EXIF resolution updated'])
    expect(readDpi(bytes)).toMatchObject({ x: 300, source: 'jfif' })
    // with the JFIF taken out again, EXIF reads 300 on its own
    const exifOnly = concat(bytes.subarray(0, 2), bytes.subarray(20))
    expect(readDpi(exifOnly)).toEqual({ format: 'jpeg', x: 300, y: 300, source: 'exif' })
    // and only the two rationals changed in the EXIF part
    const changed = differing(before.subarray(2), bytes.subarray(20))
    expect(changed.length).toBeGreaterThan(0)
    expect(changed.length).toBeLessThanOrEqual(8)
  })

  it('reads EXIF in centimetres', () => {
    const cm = concat(SOI, exifApp1(118, 3), SCAN, EOI)
    expect(readDpi(cm)).toMatchObject({ x: 299.7 })
  })
})

/* -------------------------------------------------------------- PNG */

describe('PNG density', () => {
  it('converts DPI to pixels per metre', () => {
    expect(pixelsPerMetre(72)).toBe(2835)
    expect(pixelsPerMetre(300)).toBe(11811)
  })

  it('builds a pHYs chunk with a correct CRC', () => {
    const c = physChunk(300)
    expect(c.length).toBe(21)
    const [parsed] = chunks(concat(PNG_SIG, c))
    expect(parsed.type).toBe('pHYs')
    expect(parsed.crcOk).toBe(true)
    expect([...parsed.data]).toEqual([...be32(11811), ...be32(11811), 1])
  })

  it('inserts pHYs before the first IDAT when there is none', () => {
    const before = png()
    expect(readDpi(before)).toEqual({ format: 'png' })
    const { bytes, changes } = setDpi(before, 300)
    expect(changes).toEqual(['pHYs added'])
    expect(chunks(bytes).map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND'])
    expect(chunks(bytes).every((c) => c.crcOk)).toBe(true)
    expect(readDpi(bytes)).toEqual({ format: 'png', x: 300, y: 300, source: 'phys' })
    expect(bytes.length).toBe(before.length + 21)
  })

  it('replaces an existing pHYs instead of adding a second', () => {
    const before = png(phys(2835))
    expect(readDpi(before)).toMatchObject({ x: 72 })
    const { bytes, changes } = setDpi(before, 600)
    expect(changes).toEqual(['pHYs replaced'])
    const list = chunks(bytes)
    expect(list.filter((c) => c.type === 'pHYs')).toHaveLength(1)
    expect(bytes.length).toBe(before.length)
    // only the 8 density bytes and the 4 CRC bytes differ
    const changed = differing(before, bytes)
    const at = list.find((c) => c.type === 'pHYs')!.start
    expect(
      changed.every((i) => (i >= at + 8 && i < at + 16) || (i >= at + 17 && i < at + 21)),
    ).toBe(true)
    expect(readDpi(bytes)).toMatchObject({ x: 600, y: 600 })
  })

  it('moves a pHYs that sat after IDAT to before it', () => {
    const late = concat(PNG_SIG, IHDR, IDAT, phys(2835), IEND)
    const { bytes } = setDpi(late, 96)
    expect(chunks(bytes).map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND'])
  })

  it('copies the image data chunk unchanged', () => {
    const { bytes } = setDpi(png(phys(1, 0)), 300)
    const idat = chunks(bytes).find((c) => c.type === 'IDAT')!
    expect(
      concat(
        be32(idat.data.length),
        ascii('IDAT'),
        idat.data,
        bytes.subarray(idat.start + 8 + idat.data.length, idat.start + 12 + idat.data.length),
      ),
    ).toEqual(IDAT)
  })

  it('treats a pHYs with unknown units as no DPI', () => {
    expect(readDpi(png(phys(1, 0)))).toEqual({ format: 'png' })
  })
})

/* ------------------------------------------------------------ both */

describe('setDpi', () => {
  it('refuses other formats and silly values', () => {
    expect(() => setDpi(new Uint8Array([0x47, 0x49, 0x46, 0x38]), 300)).toThrow(/JPEG and PNG/)
    expect(() => setDpi(jpegBare(), 0)).toThrow(/1 to 65535/)
    expect(() => setDpi(jpegBare(), 70000)).toThrow(/1 to 65535/)
  })

  it('names and describes', () => {
    expect(dpiFileName('photo.final.jpg', 300)).toBe('photo.final-300dpi.jpg')
    expect(dpiFileName('scan', 600)).toBe('scan-600dpi')
    expect(describeDpi({ format: 'png' })).toBe('no DPI set')
    expect(describeDpi({ format: 'png', x: 300, y: 300 })).toBe('300 dpi')
    expect(describeDpi({ format: 'png', x: 299.7, y: 150 })).toBe('299.7×150 dpi')
  })
})

describe('setFilesDpi', () => {
  const good = () =>
    new File([png() as Uint8Array<ArrayBuffer>], 'alpha.png', { type: 'image/png' })
  const bad = () => new File(['nope'], 'not-an-image.jpg', { type: 'image/jpeg' })

  it('keeps going past a bad file and says why it was left out', async () => {
    const out = await setFilesDpi([good(), bad()], 300)
    expect(out).toHaveLength(1)
    expect(out[0].file.name).toBe('alpha-300dpi.png')
    expect(out[0].warning).toMatch(/not-an-image\.jpg: not a readable JPEG or PNG/)
  })

  it('fails when no file could be changed', async () => {
    await expect(setFilesDpi([bad()], 300)).rejects.toThrow(/not a readable JPEG or PNG/)
  })
})
