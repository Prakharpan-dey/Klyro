import type { Font } from 'harfbuzzjs'
import regularUrl from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff?url'
import engineUrl from 'harfbuzzjs/dist/harfbuzz.wasm?url'
import boldUrl from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff?url'

/**
 * Hindi letters join, and change places: the sign spoken last in कि is written
 * first, and क्ष is one sign made of three. HarfBuzz, which browsers use for
 * this too, works out what to draw and where. It and the font come from this
 * site, and only once there is Hindi to write.
 */

/** A drawing of the font, and where in its syllable it goes. */
export interface Part {
  id: number
  x: number
  y: number
}

/** Letters that are drawn as one, in units of the font. */
export interface Syllable {
  text: string
  parts: Part[]
  /** how far it moves the pen */
  width: number
}

export interface HindiFont {
  name: string
  unitsPerEm: number
  tables: Map<string, Uint8Array>
  shape: (text: string) => Syllable[]
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** A WOFF is a font whose tables are each packed on their own. */
async function unpack(woff: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(woff)
  const tables = new Map<string, Uint8Array>()
  for (let i = 0; i < view.getUint16(12); i++) {
    const at = 44 + i * 20
    const tag = String.fromCharCode(...new Uint8Array(woff, at, 4))
    const [from, packed, full] = [4, 8, 12].map((o) => view.getUint32(at + o))
    const part = new Uint8Array(woff, from, packed)
    tables.set(tag, packed < full ? await inflate(part) : part)
  }
  return tables
}

/** Puts tables back together as a plain font file. */
export function joinTables(tables: Map<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const tags = [...tables.keys()].sort()
  const size = (tag: string) => (tables.get(tag)!.length + 3) & ~3
  let at = 12 + tags.length * 16
  const out = new Uint8Array(at + tags.reduce((sum, tag) => sum + size(tag), 0))
  const view = new DataView(out.buffer)
  const power = Math.floor(Math.log2(tags.length))
  view.setUint32(0, 0x10000)
  view.setUint16(4, tags.length)
  view.setUint16(6, 2 ** power * 16)
  view.setUint16(8, power)
  view.setUint16(10, tags.length * 16 - 2 ** power * 16)
  tags.forEach((tag, i) => {
    const table = tables.get(tag)!
    out.set(table, at)
    let sum = 0
    for (let k = at; k < at + size(tag); k += 4) sum = (sum + view.getUint32(k)) >>> 0
    const entry = 12 + i * 16
    for (let k = 0; k < 4; k++) out[entry + k] = tag.charCodeAt(k)
    view.setUint32(entry + 4, sum)
    view.setUint32(entry + 8, at)
    view.setUint32(entry + 12, table.length)
    at += size(tag)
  })
  return out
}

async function open(url: string, name: string): Promise<HindiFont> {
  // the engine never starts again once its file failed to arrive, so that comes first
  const [answer, engine] = await Promise.all([fetch(url), fetch(engineUrl)])
  if (!answer.ok || !engine.ok) throw new Error(`Answered ${answer.status}, ${engine.status}`)
  await engine.arrayBuffer()
  const hb = await import('harfbuzzjs')
  const tables = await unpack(await answer.arrayBuffer())
  const font: Font = new hb.Font(new hb.Face(new hb.Blob(joinTables(tables))))
  const head = tables.get('head')!
  const unitsPerEm = new DataView(head.buffer, head.byteOffset).getUint16(18)

  const shape = (text: string): Syllable[] => {
    const buffer = new hb.Buffer()
    buffer.addText(text)
    buffer.setDirection(hb.Direction.LTR)
    buffer.setScript('Deva')
    buffer.setLanguage('hi')
    hb.shape(font, buffer)
    const signs = buffer.getGlyphInfosAndPositions()
    const out: Syllable[] = []
    for (let start = 0, end = 0; start < signs.length; start = end) {
      const { cluster } = signs[start]
      while (end < signs.length && signs[end].cluster === cluster) end++
      let width = 0
      const parts = signs.slice(start, end).map((sign) => {
        const { codepoint: id, xAdvance = 0, xOffset = 0, yOffset = 0 } = sign
        const part = { id, x: width + xOffset, y: yOffset }
        width += xAdvance
        return part
      })
      out.push({ text: text.slice(cluster, signs[end]?.cluster ?? text.length), parts, width })
    }
    return out
  }
  return { name, unitsPerEm, tables, shape }
}

const opened = new Map<string, Promise<HindiFont>>()

export function hindiFont(bold: boolean): Promise<HindiFont> {
  const url = bold ? boldUrl : regularUrl
  let font = opened.get(url)
  if (!font) {
    font = open(url, `NotoSansDevanagari-${bold ? 'Bold' : 'Regular'}`).catch((err: unknown) => {
      opened.delete(url)
      throw new Error(
        'The font for Hindi and the rupee sign could not be loaded. Check the connection, reload the page and try again',
        { cause: err },
      )
    })
    opened.set(url, font)
  }
  return font
}
