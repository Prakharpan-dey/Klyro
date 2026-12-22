import { describe, expect, it } from 'vitest'
import { isPng, linkSnippet, squarePlacement, webManifest, writeIco } from './ico'

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** A stand-in PNG: the real signature, then filler that marks which one it is. */
function fakePng(tag: number, length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  bytes.set(SIGNATURE)
  bytes.fill(tag, SIGNATURE.length)
  return bytes
}

interface ParsedEntry {
  width: number
  height: number
  colors: number
  reserved: number
  planes: number
  bpp: number
  length: number
  offset: number
  payload: Uint8Array
}

/** Reads an ICO the way an independent reader would, from the bytes alone. */
function parseIco(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const reserved = view.getUint16(0, true)
  const type = view.getUint16(2, true)
  const count = view.getUint16(4, true)
  const entries: ParsedEntry[] = []
  for (let i = 0; i < count; i++) {
    const at = 6 + 16 * i
    const length = view.getUint32(at + 8, true)
    const offset = view.getUint32(at + 12, true)
    entries.push({
      width: bytes[at] || 256,
      height: bytes[at + 1] || 256,
      colors: bytes[at + 2],
      reserved: bytes[at + 3],
      planes: view.getUint16(at + 4, true),
      bpp: view.getUint16(at + 6, true),
      length,
      offset,
      payload: bytes.subarray(offset, offset + length),
    })
  }
  return { reserved, type, count, entries }
}

describe('writeIco', () => {
  const images = [
    { size: 16, png: fakePng(1, 40) },
    { size: 32, png: fakePng(2, 75) },
    { size: 48, png: fakePng(3, 120) },
  ]
  const ico = writeIco(images)

  it('writes the ICONDIR header', () => {
    expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 3, 0])
  })

  it('is exactly header, directory and payloads long', () => {
    expect(ico.length).toBe(6 + 16 * 3 + 40 + 75 + 120)
  })

  it('writes each directory entry', () => {
    // first entry, byte for byte
    expect([...ico.subarray(6, 22)]).toEqual([16, 16, 0, 0, 1, 0, 32, 0, 40, 0, 0, 0, 54, 0, 0, 0])
    const { entries } = parseIco(ico)
    expect(entries.map((e) => [e.width, e.height])).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ])
    for (const e of entries) {
      expect(e.colors).toBe(0)
      expect(e.reserved).toBe(0)
      expect(e.planes).toBe(1)
      expect(e.bpp).toBe(32)
    }
  })

  it('points every entry at a PNG signature, back to back', () => {
    const { entries } = parseIco(ico)
    expect(entries.map((e) => e.offset)).toEqual([54, 94, 169])
    expect(entries.map((e) => e.length)).toEqual([40, 75, 120])
    for (const e of entries) expect([...ico.subarray(e.offset, e.offset + 8)]).toEqual(SIGNATURE)
  })

  it('reads back the same payloads', () => {
    const parsed = parseIco(ico)
    expect(parsed.reserved).toBe(0)
    expect(parsed.type).toBe(1)
    expect(parsed.count).toBe(3)
    parsed.entries.forEach((e, i) => {
      expect(e.payload).toEqual(images[i].png)
      expect(isPng(e.payload)).toBe(true)
    })
  })

  it('writes 256 as 0', () => {
    const big = writeIco([{ size: 256, png: fakePng(9, 20) }])
    expect(big[6]).toBe(0)
    expect(big[7]).toBe(0)
    expect(parseIco(big).entries[0].width).toBe(256)
  })

  it('refuses sizes it cannot store and payloads that are not PNG', () => {
    expect(() => writeIco([])).toThrow()
    expect(() => writeIco([{ size: 300, png: fakePng(1, 20) }])).toThrow(/256/)
    expect(() => writeIco([{ size: 16, png: new Uint8Array(20) }])).toThrow(/PNG/)
  })
})

describe('squarePlacement', () => {
  it('crops the centred square of a wide picture', () => {
    expect(squarePlacement(400, 200, 32, 'crop')).toEqual({
      sx: 100,
      sy: 0,
      sw: 200,
      sh: 200,
      dx: 0,
      dy: 0,
      dw: 32,
      dh: 32,
    })
  })

  it('pads a tall picture with bands left and right', () => {
    expect(squarePlacement(100, 200, 64, 'pad')).toEqual({
      sx: 0,
      sy: 0,
      sw: 100,
      sh: 200,
      dx: 16,
      dy: 0,
      dw: 32,
      dh: 64,
    })
  })

  it('leaves a square picture whole either way', () => {
    const crop = squarePlacement(50, 50, 16, 'crop')
    const pad = squarePlacement(50, 50, 16, 'pad')
    expect(crop).toEqual(pad)
  })
})

describe('webManifest', () => {
  it('names the icons and colours', () => {
    const m = JSON.parse(
      webManifest({
        name: 'Corner Bakery',
        shortName: 'Bakery',
        themeColor: '#aa3300',
        backgroundColor: '#ffffff',
      }),
    )
    expect(m.name).toBe('Corner Bakery')
    expect(m.short_name).toBe('Bakery')
    expect(m.theme_color).toBe('#aa3300')
    expect(m.background_color).toBe('#ffffff')
    expect(m.icons).toEqual([
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ])
  })

  it('fills in a missing short name from the name', () => {
    const m = JSON.parse(
      webManifest({
        name: 'A very long site name',
        shortName: ' ',
        themeColor: '#000000',
        backgroundColor: '#000000',
      }),
    )
    expect(m.short_name).toBe('A very long')
  })

  it('keeps a short name whole and cuts a long one at a word', () => {
    const short = (name: string) =>
      JSON.parse(
        webManifest({ name, shortName: '', themeColor: '#000000', backgroundColor: '#000000' }),
      ).short_name
    expect(short('Bakery')).toBe('Bakery')
    expect(short('Corner Bakery')).toBe('Corner')
    expect(short('Supercalifragilistic')).toBe('Supercalifra')
  })
})

describe('linkSnippet', () => {
  it('links every file in the set', () => {
    const html = linkSnippet('#123456')
    for (const f of [
      'favicon.ico',
      'favicon-32.png',
      'favicon-16.png',
      'apple-touch-icon.png',
      'site.webmanifest',
    ]) {
      expect(html).toContain(f)
    }
    expect(html).toContain('content="#123456"')
  })
})
