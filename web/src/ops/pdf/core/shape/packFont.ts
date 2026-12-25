import type { PDFDocument, PDFRef } from 'pdf-lib'
import { joinTables, type HindiFont, type Syllable } from './engine'

type Lib = typeof import('pdf-lib')

const viewOf = ({ buffer, byteOffset, byteLength }: Uint8Array) =>
  new DataView(buffer, byteOffset, byteLength)
const hex = (value: number) => value.toString(16).padStart(4, '0')

/**
 * Packs what a document uses of a font, and no more, into it.
 *
 * Every syllable becomes one sign of the new font, put together from the
 * drawings of the old one. A reader then has nothing to put in a wrong order:
 * each sign it meets stands for the letters as they were typed.
 */
export class PackedFont {
  readonly font: HindiFont
  readonly ref: PDFRef
  private readonly lib: Lib
  private readonly doc: PDFDocument
  /** the first sign of a font is the one for what it lacks */
  private readonly used: Syllable[] = [{ text: '', parts: [], width: 0 }]
  private readonly codes = new Map<string, string>()

  constructor(lib: Lib, doc: PDFDocument, font: HindiFont) {
    this.lib = lib
    this.doc = doc
    this.font = font
    this.ref = doc.context.nextRef()
  }

  /** The number a syllable goes by in this document, as a PDF writes it. */
  code(syllable: Syllable): string {
    // the same letters can be drawn in more than one way, and spaces differ in width
    const key = JSON.stringify([syllable.text, syllable.width, syllable.parts])
    let code = this.codes.get(key)
    if (code === undefined) {
      code = hex(this.used.push(syllable) - 1)
      this.codes.set(key, code)
    }
    return code
  }

  /** Writes the font into the document, once everything is drawn. */
  write() {
    if (this.used.length === 1) return
    const { context } = this.doc
    const { font, used } = this
    const em = (value: number) => Math.round((value * 1000) / font.unitsPerEm)
    const [head, hhea] = ['head', 'hhea'].map((tag) => viewOf(font.tables.get(tag)!))
    const name = `${this.tag()}+${font.name}`
    const file = joinTables(this.build())

    const signs = context.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: name,
      CIDSystemInfo: {
        Registry: this.lib.PDFString.of('Adobe'),
        Ordering: this.lib.PDFString.of('Identity'),
        Supplement: 0,
      },
      FontDescriptor: context.register(
        context.obj({
          Type: 'FontDescriptor',
          FontName: name,
          Flags: 4,
          FontBBox: [36, 38, 40, 42].map((at) => em(head.getInt16(at))),
          ItalicAngle: 0,
          Ascent: em(hhea.getInt16(4)),
          Descent: em(hhea.getInt16(6)),
          CapHeight: 714,
          StemV: font.name.endsWith('Bold') ? 140 : 80,
          FontFile2: context.register(context.flateStream(file, { Length1: file.length })),
        }),
      ),
      CIDToGIDMap: 'Identity',
      DW: 0,
      W: [0, used.map(({ width }) => em(width))],
    })
    context.assign(
      this.ref,
      context.obj({
        Type: 'Font',
        Subtype: 'Type0',
        BaseFont: name,
        Encoding: 'Identity-H',
        DescendantFonts: [context.register(signs)],
        ToUnicode: context.register(context.flateStream(this.meanings())),
      }),
    )
  }

  /** Six letters in front of a font's name say which part of it this is. */
  private tag(): string {
    let sum = 7
    for (const { text } of this.used)
      for (let i = 0; i <= text.length; i++)
        sum = (Math.imul(sum, 31) + (text.charCodeAt(i) || 1)) >>> 0
    return Array.from({ length: 6 }, (_, i) =>
      String.fromCharCode(65 + (Math.floor(sum / 26 ** i) % 26)),
    ).join('')
  }

  /** The table that says which letters each number stands for. */
  private meanings(): string {
    const lines = this.used.flatMap(({ text }, number) =>
      text ? [`<${hex(number)}> <${text.replace(/[^]/g, (unit) => hex(unit.charCodeAt(0)))}>`] : [],
    )
    const blocks: string[] = []
    // a block may hold a hundred at most
    for (let i = 0; i < lines.length; i += 100) {
      const block = lines.slice(i, i + 100)
      blocks.push(`${block.length} beginbfchar\n${block.join('\n')}\nendbfchar`)
    }
    return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <ffff>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`
  }

  /** The tables of the new font. */
  private build(): Map<string, Uint8Array> {
    const { tables } = this.font
    const glyf = tables.get('glyf')!
    const loca = viewOf(tables.get('loca')!)
    const long = viewOf(tables.get('head')!).getInt16(50) === 1
    const place = (id: number) => (long ? loca.getUint32(id * 4) : loca.getUint16(id * 2) * 2)
    const drawingOf = (id: number) => glyf.slice(place(id), place(id + 1))

    // the syllables come first, then the drawings they are put together from
    const count = this.used.length
    const ids: number[] = []
    const numbers = new Map<number, number>()
    const numberOf = (id: number) => {
      let number = numbers.get(id)
      if (number === undefined) numbers.set(id, (number = count + ids.push(id) - 1))
      return number
    }
    const drawings = this.used.map(({ parts }) =>
      compose(
        parts
          .map(({ id, x, y }) => ({ number: numberOf(id), x, y, drawing: drawingOf(id) }))
          .filter(({ drawing }) => drawing.length),
      ),
    )
    // the list grows on the way: some drawings are put together from others
    for (let i = 0; i < ids.length; i++) {
      const drawing = drawingOf(ids[i])
      drawings.push(drawing)
      if (!drawing.length) continue
      const view = viewOf(drawing)
      if (view.getInt16(0) >= 0) continue
      for (let at = 10, more = true; more;) {
        const flags = view.getUint16(at)
        view.setUint16(at + 2, numberOf(view.getUint16(at + 2)))
        const scale = flags & 0x08 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0
        at += 4 + (flags & 0x01 ? 4 : 2) + scale
        more = Boolean(flags & 0x20)
      }
    }

    const widths = new DataView(new ArrayBuffer(drawings.length * 4))
    const places = new DataView(new ArrayBuffer((drawings.length + 1) * 4))
    let at = 0
    drawings.forEach((drawing, i) => {
      widths.setUint16(i * 4, this.used[i]?.width ?? 0)
      // a drawing is put where its left edge says, so that has to be its own
      if (drawing.length) widths.setInt16(i * 4 + 2, viewOf(drawing).getInt16(2))
      places.setUint32(i * 4, at)
      at += (drawing.length + 3) & ~3
    })
    places.setUint32(drawings.length * 4, at)
    const outlines = new Uint8Array(at)
    drawings.forEach((drawing, i) => outlines.set(drawing, places.getUint32(i * 4)))

    const [head, hhea, maxp] = ['head', 'hhea', 'maxp'].map((tag) => tables.get(tag)!.slice())
    viewOf(head).setInt16(50, 1)
    viewOf(hhea).setUint16(34, drawings.length)
    const most = viewOf(maxp)
    const parts = Math.max(...this.used.map((syllable) => syllable.parts.length))
    // the most points and curves a drawing may have, for a reader to set room aside
    const [points, curves, pointsInAll, curvesInAll] = [6, 8, 10, 12].map((o) => most.getUint16(o))
    most.setUint16(4, drawings.length)
    most.setUint16(10, Math.min(0xffff, parts * Math.max(points, pointsInAll)))
    most.setUint16(12, Math.min(0xffff, parts * Math.max(curves, curvesInAll)))
    most.setUint16(28, Math.max(parts, most.getUint16(28)))
    most.setUint16(30, most.getUint16(30) + 1)
    return new Map([
      ['glyf', outlines],
      ['head', head],
      ['hhea', hhea],
      ['hmtx', new Uint8Array(widths.buffer)],
      ['loca', new Uint8Array(places.buffer)],
      ['maxp', maxp],
    ])
  }
}

/** A drawing that says which others to put where. */
function compose(
  parts: { number: number; x: number; y: number; drawing: Uint8Array }[],
): Uint8Array {
  if (!parts.length) return new Uint8Array()
  const out = new Uint8Array(10 + parts.length * 8)
  const view = viewOf(out)
  view.setInt16(0, -1)
  // the edges of the whole: left and bottom at their least, right and top at their most
  const edges = parts.map(({ x, y, drawing }) =>
    [x, y, x, y].map((shift, i) => shift + viewOf(drawing).getInt16(2 + i * 2)),
  )
  for (let i = 0; i < 4; i++) {
    const values = edges.map((edge) => edge[i])
    view.setInt16(2 + i * 2, i < 2 ? Math.min(...values) : Math.max(...values))
  }
  parts.forEach(({ number, x, y }, i) => {
    const at = 10 + i * 8
    // both shifts are whole words, in units of the font, and maybe more follow
    view.setUint16(at, 0x0003 | (i < parts.length - 1 ? 0x0020 : 0))
    view.setUint16(at + 2, number)
    view.setInt16(at + 4, x)
    view.setInt16(at + 6, y)
  })
  return out
}
