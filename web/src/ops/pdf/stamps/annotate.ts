import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { pageFrame, type PageFrame } from '../core/margins'
import type { FractionBox } from '../secure/redact'
import { openFaces } from '../core/shape/faces'
import { keepDrawable, leftOut } from '../core/shape/letters'
import { anchorPosition, embedFont, mmToPt, UnsupportedTextError, type Anchor } from '../core/stamp'

/**
 * Marks a document up without changing what it says.
 *
 * The opposite of redaction, and worth keeping apart from it for that reason:
 * nothing here removes anything, and the text under a highlight stays
 * selectable and searchable. Highlights are drawn with a multiply blend so the
 * words show through, the way a marker pen behaves on paper.
 *
 * Marks are real page content rather than PDF annotation objects. Annotations
 * are easy to write and easy for a reader to hide, move or strip; a highlight
 * that vanishes in whatever the recipient opens it in is worse than none.
 */

export type HighlightColour = 'yellow' | 'green' | 'pink' | 'blue'

const COLOURS: Record<HighlightColour, [number, number, number]> = {
  yellow: [1, 0.92, 0.23],
  green: [0.45, 0.9, 0.45],
  pink: [1, 0.55, 0.75],
  blue: [0.5, 0.8, 1],
}

export interface AnnotateParams {
  /** areas to highlight, as fractions of their page */
  highlights: FractionBox[]
  colour: HighlightColour
  /** a short note stamped in the same place on every page it applies to */
  note?: string
  noteAnchor: Anchor
  /** pages the note goes on; the highlights carry their own page numbers */
  notePages: number[]
  noteSize: number
}

/**
 * Turns a box drawn on screen into one in the page's own coordinates.
 *
 * The preview shows the page turned and cropped, and measures from the top
 * left. A PDF measures from the bottom left of the page as it was before either.
 */
export function fractionToBox(
  { x, y, w, h }: Omit<FractionBox, 'page'>,
  frame: Pick<PageFrame, 'x' | 'y' | 'width' | 'height' | 'turns'>,
) {
  const [left, bottom, wide, high] = [
    [x, 1 - y - h, w, h],
    [y, x, h, w],
    [1 - x - w, y, w, h],
    [1 - y - h, 1 - x - w, h, w],
  ][frame.turns]
  return {
    x: frame.x + left * frame.width,
    y: frame.y + bottom * frame.height,
    width: wide * frame.width,
    height: high * frame.height,
  }
}

export class NothingToMarkError extends Error {
  constructor() {
    super('Nothing to add. Drag across the page to highlight, or write a note.')
  }
}

export async function annotatePdf(
  file: File,
  params: AnnotateParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  let lost = ''
  const note = keepDrawable(params.note?.trim() ?? '', (signs) => (lost += signs))
  if (!note && leftOut(lost)) throw new UnsupportedTextError(lost)
  if (!params.highlights.length && !note) throw new NothingToMarkError()

  onProgress?.(0, 1, 'Opening the document')
  const doc = await loadPdf(file)
  const lib = await pdfLib()
  const { BlendMode, degrees, rgb } = lib
  const [r, g, b] = COLOURS[params.colour]
  const faces = await openFaces(doc, { regular: note, together: true })
  const font = faces.of(await embedFont(doc, 'helvetica', false))

  const pages = doc.getPages()
  let marks = 0

  for (const highlight of params.highlights) {
    const page = pages[highlight.page]
    if (!page) continue

    const box = fractionToBox(highlight, pageFrame(lib, page.node))
    page.drawRectangle({
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      color: rgb(r, g, b),
      // without this the fill would sit on top of the words and hide them
      blendMode: BlendMode.Multiply,
    })
    marks++
  }

  if (note) {
    const width = font.widthOfTextAtSize(note, params.noteSize)
    const padding = params.noteSize * 0.5

    for (const index of params.notePages) {
      const page = pages[index]
      if (!page) continue

      // placed on the page as it is seen, then turned with it to stay upright
      const frame = pageFrame(lib, page.node)
      const sideways = frame.turns % 2 === 1
      const view = {
        width: sideways ? frame.height : frame.width,
        height: sideways ? frame.width : frame.height,
      }
      const box = { width: width + padding * 2, height: params.noteSize + padding * 2 }
      const corner = anchorPosition(view, box.width, box.height, params.noteAnchor, mmToPt(12))
      const at = (x: number, y: number) =>
        [
          { x: frame.x + x, y: frame.y + y },
          { x: frame.x + frame.width - y, y: frame.y + x },
          { x: frame.x + frame.width - x, y: frame.y + frame.height - y },
          { x: frame.x + y, y: frame.y + frame.height - x },
        ][frame.turns]
      const rotate = degrees(frame.turns * 90)

      page.drawRectangle({
        ...at(corner.x, corner.y),
        ...box,
        rotate,
        color: rgb(r, g, b),
        borderColor: rgb(0.2, 0.2, 0.2),
        borderWidth: 0.5,
      })
      font.draw(page, note, {
        ...at(corner.x + padding, corner.y + padding),
        size: params.noteSize,
        rotate,
        color: rgb(0.1, 0.1, 0.1),
      })
      marks++
    }
  }

  faces.finish()
  onProgress?.(1, 1, 'Saving')

  return {
    file: await savePdf(doc, `${baseName(file.name)}-marked.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${marks} mark${marks === 1 ? '' : 's'}`,
    warning: leftOut(lost),
  }
}
