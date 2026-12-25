import type {
  Color,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFOperator,
  PDFPage,
  PDFRef,
  Rotation,
} from 'pdf-lib'
import { pdfLib } from '../load'
import { hindiFont, type HindiFont, type Syllable } from './engine'
import { hasHindi, pieces } from './letters'
import { PackedFont } from './packFont'

/** A font of the PDF itself, with the one for Hindi behind it. */
export interface Face {
  widthOfTextAtSize: (text: string, size: number) => number
  heightAtSize: PDFFont['heightAtSize']
  draw: (page: PDFPage, text: string, look: Look) => void
}

export interface Look {
  x: number
  y: number
  size: number
  color?: Color
  opacity?: number
  rotate?: Rotation
}

export interface Faces {
  of: (font: PDFFont, bold?: boolean) => Face
  /** to be called once everything is drawn, before the document is saved */
  finish: () => void
}

export interface FacesOptions {
  /** text in the regular weight, and in bold: it decides what is loaded */
  regular?: string
  bold?: string
  /**
   * One font for all pages, for a stamp that says the same on each. Otherwise a
   * page has its own: a font lists the syllables it is used for, and those of a
   * page that is later deleted or redacted have to go with it.
   */
  together?: boolean
}

interface Shaped {
  syllables: Syllable[]
  /** in ems */
  width: number
}

/**
 * Faces that draw Latin letters with the font they are given, and Hindi and the
 * rupee sign with one that is packed in. Text without either is drawn just as
 * it would be without this, and nothing is loaded for it.
 */
export async function openFaces(
  doc: PDFDocument,
  { regular = '', bold = '', together = false }: FacesOptions,
): Promise<Faces> {
  const lib = await pdfLib()
  const [plain, heavy] = await Promise.all(
    [regular, bold].map((text, i) => (hasHindi(text) ? hindiFont(i === 1) : undefined)),
  )
  const packed = new Map<PDFPage | undefined, Map<HindiFont, PackedFont>>()
  const packedFor = (page: PDFPage, font: HindiFont) => {
    const place = together ? undefined : page
    let fonts = packed.get(place)
    if (!fonts) packed.set(place, (fonts = new Map()))
    let found = fonts.get(font)
    if (!found) fonts.set(font, (found = new PackedFont(lib, doc, font)))
    return found
  }

  // a page names each thing it draws with once, however often that is
  const names = new WeakMap<PDFPage, Map<unknown, PDFName>>()
  const nameOn = (page: PDFPage, key: unknown, make: () => PDFName) => {
    let known = names.get(page)
    if (!known) names.set(page, (known = new Map()))
    let name = known.get(key)
    if (!name) known.set(key, (name = make()))
    return name
  }
  /** see-through lines, each kept as a drawing of its own */
  const layers = new Map<string, PDFRef>()
  const placeNumbers = new WeakMap<PDFPage, number>()
  let places = 0

  const of = (font: PDFFont, isBold = false): Face => {
    const hindi = isBold ? heavy : plain
    const words = new Map<string, Shaped>()
    const shape = (text: string): Shaped => {
      if (!hindi) throw new Error('The font for Hindi was not opened')
      let shaped = words.get(text)
      if (shaped) return shaped
      if (text === ' ') {
        // the same space as between Latin words
        const width = font.widthOfTextAtSize(' ', 1)
        const units = Math.round(width * hindi.unitsPerEm)
        shaped = { syllables: [{ text, parts: [], width: units }], width }
      } else {
        const syllables = hindi.shape(text)
        const units = syllables.reduce((sum, { width }) => sum + width, 0)
        shaped = { syllables, width: units / hindi.unitsPerEm }
      }
      words.set(text, shaped)
      return shaped
    }
    const letters = new Map<string, number>()
    // letter by letter, as that is how a reader moves on
    const latinWidth = (text: string) => {
      let total = 0
      for (const char of text) {
        let width = letters.get(char)
        if (width === undefined) letters.set(char, (width = font.widthOfTextAtSize(char, 1)))
        total += width
      }
      return total
    }
    /** Word by word, as the same words come back again and again. */
    const wordsOf = (text: string) => text.split(/( )/).filter(Boolean).map(shape)
    const hindiWidth = (text: string) => wordsOf(text).reduce((sum, { width }) => sum + width, 0)

    /** A line of mixed text; `nameOf` gives the name a font goes by where this is drawn. */
    const write = (
      page: PDFPage,
      text: string,
      look: Look,
      nameOf: (ref: PDFRef) => PDFName,
    ): PDFOperator[] => {
      const angle = ((look.rotate ? lib.toDegrees(look.rotate) : 0) * Math.PI) / 180
      const out: PDFOperator[] = []
      let along = 0
      for (const piece of pieces(text)) {
        let ref = font.ref
        let codes
        if (piece.hindi) {
          const pack = packedFor(page, hindi!)
          ref = pack.ref
          codes = lib.PDFHexString.of(
            wordsOf(piece.text)
              .flatMap(({ syllables }) => syllables.map((syllable) => pack.code(syllable)))
              .join(''),
          )
        } else codes = font.encodeText(piece.text)
        out.push(
          ...lib.drawLinesOfText([codes], {
            x: look.x + along * Math.cos(angle),
            y: look.y + along * Math.sin(angle),
            size: look.size,
            color: look.color ?? lib.rgb(0, 0, 0),
            rotate: look.rotate ?? lib.degrees(0),
            xSkew: lib.degrees(0),
            ySkew: lib.degrees(0),
            lineHeight: look.size,
            font: nameOf(ref),
          }),
        )
        along += look.size * (piece.hindi ? hindiWidth(piece.text) : latinWidth(piece.text))
      }
      return out
    }

    const widthOf = (text: string, size: number) =>
      hasHindi(text)
        ? size *
          pieces(text).reduce(
            (sum, piece) =>
              sum + (piece.hindi ? hindiWidth(piece.text) : font.widthOfTextAtSize(piece.text, 1)),
            0,
          )
        : font.widthOfTextAtSize(text, size)

    /**
     * Hindi letters overlap where they join, and drawn see-through one by one
     * those places would show darker. So the line becomes one drawing first,
     * and that is made see-through as a whole.
     */
    const layer = (page: PDFPage, text: string, look: Look): PDFRef => {
      if (!placeNumbers.has(page)) placeNumbers.set(page, ++places)
      const key = JSON.stringify([
        together ? 0 : placeNumbers.get(page),
        font.ref.tag,
        text,
        look.size,
        look.color,
        look.rotate,
      ])
      let ref = layers.get(key)
      if (ref) return ref
      const fonts = new Map<PDFRef, PDFName>()
      const written = write(page, text, { ...look, x: 0, y: 0 }, (used) => {
        let name = fonts.get(used)
        if (!name) fonts.set(used, (name = lib.PDFName.of(`F${fonts.size}`)))
        return name
      })
      const Font = doc.context.obj({})
      for (const [used, name] of fonts) Font.set(name, used)
      const reach = Math.ceil(widthOf(text, look.size) + look.size * 2)
      ref = doc.context.register(
        doc.context.formXObject(written, {
          BBox: [-reach, -reach, reach, reach],
          Resources: { Font },
          Group: { Type: 'Group', S: 'Transparency' },
        }),
      )
      layers.set(key, ref)
      return ref
    }

    return {
      heightAtSize: (size, options) => font.heightAtSize(size, options),
      widthOfTextAtSize: widthOf,
      draw: (page, text, look) => {
        if (!hasHindi(text)) {
          page.drawText(text, { ...look, font })
          return
        }
        const { opacity = 1 } = look
        if (opacity >= 1) {
          page.pushOperators(
            ...write(page, text, look, (ref) =>
              nameOn(page, ref, () => page.node.newFontDictionary('Font', ref)),
            ),
          )
          return
        }
        const drawing = layer(page, text, look)
        const state = { Type: 'ExtGState', ca: opacity, CA: opacity }
        page.pushOperators(
          lib.pushGraphicsState(),
          lib.setGraphicsState(
            nameOn(page, opacity, () => page.node.newExtGState('GS', doc.context.obj(state))),
          ),
          lib.translate(look.x, look.y),
          lib.drawObject(nameOn(page, drawing, () => page.node.newXObject('Line', drawing))),
          lib.popGraphicsState(),
        )
      },
    }
  }

  return {
    of,
    finish: () => {
      for (const fonts of packed.values()) for (const font of fonts.values()) font.write()
    },
  }
}
