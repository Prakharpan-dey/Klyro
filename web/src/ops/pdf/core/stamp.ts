import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from './load'

export type Anchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'center'

export type FontFamily = 'helvetica' | 'times' | 'courier'

export const MM_PER_PT = 25.4 / 72
export const mmToPt = (mm: number) => mm / MM_PER_PT

/** pdf-lib's standard fonts only encode Latin-1; anything else needs an embedded font. */
export class UnsupportedTextError extends Error {
  constructor() {
    super(
      'Standard PDF fonts only cover Latin letters and common punctuation. Characters from other scripts cannot be drawn yet.',
    )
  }
}

export function assertLatin(text: string) {
  // the same set stripNonLatin keeps, so a smart quote or a euro pasted from a
  // word processor is drawn rather than refused
  if (new RegExp(NON_LATIN.source).test(text)) throw new UnsupportedTextError()
}

// WinAnsi covers Latin-1 plus the punctuation word processors insert on their
// own: smart quotes, dashes, the ellipsis, the bullet, daggers and the euro.
// Everything past that has no glyph in a standard font. Keeping the bullet in
// this set matters more than it looks: every converted list is marked with one.
// oxlint-disable-next-line no-control-regex -- the range starts at character 0
const NON_LATIN = /[^\x00-ÿ‘’‚“”„–—†‡•…‰‹›€ƒˆ˜™ŠŒŽšœžŸ]/g

/**
 * Drops what a standard font cannot draw, reporting how much went.
 *
 * The alternative is `assertLatin`, which refuses the whole job. For a stamp
 * that is right — a signature line with characters missing is worse than an
 * error. For a document conversion it is not: losing a stray glyph from forty
 * pages should not cost the other thirty-nine, so the caller warns instead.
 */
export function stripNonLatin(text: string, onDrop?: (count: number) => void): string {
  return text.replace(NON_LATIN, (match) => {
    onDrop?.(match.length)
    return ''
  })
}

export async function embedFont(doc: PDFDocument, family: FontFamily, bold: boolean) {
  const { StandardFonts } = await pdfLib()
  const map = {
    helvetica: bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica,
    times: bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman,
    courier: bold ? StandardFonts.CourierBold : StandardFonts.Courier,
  }
  return doc.embedFont(map[family])
}

/** Bottom-left corner for a box of the given size, placed at an anchor inside the page margins. */
export function anchorPosition(
  page: Pick<PDFPage, 'getSize'> | { width: number; height: number },
  boxWidth: number,
  boxHeight: number,
  anchor: Anchor,
  marginPt: number,
) {
  const { width, height } = 'getSize' in page ? page.getSize() : page
  const [vertical, horizontal] = anchor === 'center' ? ['center', 'center'] : anchor.split('-')

  const x =
    horizontal === 'left'
      ? marginPt
      : horizontal === 'right'
        ? width - marginPt - boxWidth
        : (width - boxWidth) / 2
  const y =
    vertical === 'top'
      ? height - marginPt - boxHeight
      : vertical === 'bottom'
        ? marginPt
        : (height - boxHeight) / 2

  return { x, y }
}

export interface TextStampOptions {
  /** 0-based page indices to stamp; every page when omitted */
  pages?: number[]
  /** the text for one page; return an empty string to skip it */
  textFor: (pageIndex: number, pageCount: number) => string
  anchor: Anchor
  family: FontFamily
  bold?: boolean
  size: number
  marginMm: number
  opacity?: number
  /** counter-clockwise degrees, used by the watermark */
  rotate?: number
  color?: { r: number; g: number; b: number }
  /** repeat the text across the whole page, for watermarks */
  tile?: boolean
  suffix: string
}

export async function stampText(file: File, options: TextStampOptions): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const { degrees, rgb } = await pdfLib()
  const font = await embedFont(doc, options.family, options.bold ?? false)
  const pages = doc.getPages()
  const only = options.pages ? new Set(options.pages) : null
  const margin = mmToPt(options.marginMm)
  const color = options.color ?? { r: 0, g: 0, b: 0 }

  pages.forEach((page, index) => {
    if (only && !only.has(index)) return
    const text = options.textFor(index, pages.length)
    if (!text) return
    assertLatin(text)

    const common = {
      font,
      size: options.size,
      color: rgb(color.r, color.g, color.b),
      opacity: options.opacity ?? 1,
      rotate: degrees(options.rotate ?? 0),
    }

    if (options.tile) {
      drawTiled(page, text, font, options.size, common)
      return
    }

    const width = font.widthOfTextAtSize(text, options.size)
    const height = font.heightAtSize(options.size)
    const angle = ((options.rotate ?? 0) * Math.PI) / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    // pdf-lib rotates around the text origin, so place the origin such that the
    // rotated box lands where the anchor asks for it
    const boxWidth = Math.abs(width * cos) + Math.abs(height * sin)
    const boxHeight = Math.abs(width * sin) + Math.abs(height * cos)
    const box = anchorPosition(page, boxWidth, boxHeight, options.anchor, margin)
    const centreX = box.x + boxWidth / 2
    const centreY = box.y + boxHeight / 2
    const x = centreX - ((width / 2) * cos - (height / 2) * sin)
    const y = centreY - ((width / 2) * sin + (height / 2) * cos)

    page.drawText(text, { ...common, x, y })
  })

  return {
    file: await savePdf(doc, `${baseName(file.name)}${options.suffix}.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${pages.length} pp`,
  }
}

function drawTiled(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  common: Parameters<PDFPage['drawText']>[1],
) {
  const { width, height } = page.getSize()
  const textWidth = font.widthOfTextAtSize(text, size)
  const stepX = textWidth + size * 4
  const stepY = size * 6
  for (let y = 0; y < height + stepY; y += stepY) {
    for (let x = -textWidth; x < width + stepX; x += stepX) {
      page.drawText(text, { ...common, x, y })
    }
  }
}

export interface ImageStampOptions {
  png: ArrayBuffer
  /** 0-based page indices; every page when omitted */
  pages?: number[]
  anchor: Anchor
  /** printed width in millimetres; height follows the image ratio */
  widthMm: number
  marginMm: number
  opacity?: number
  suffix: string
}

export async function stampImage(file: File, options: ImageStampOptions): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const image = await doc.embedPng(options.png)
  const pages = doc.getPages()
  const only = options.pages ? new Set(options.pages) : null
  const margin = mmToPt(options.marginMm)
  const width = mmToPt(options.widthMm)
  const height = (image.height / image.width) * width

  pages.forEach((page, index) => {
    if (only && !only.has(index)) return
    const { x, y } = anchorPosition(page, width, height, options.anchor, margin)
    page.drawImage(image, { x, y, width, height, opacity: options.opacity ?? 1 })
  })

  return {
    file: await savePdf(doc, `${baseName(file.name)}${options.suffix}.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${pages.length} pp`,
  }
}

/**
 * A box on the page as the reader sees it: fractions of the visible page,
 * measured from the top-left corner. The UI works in these because they survive
 * rotation, zoom and a page whose crop box does not start at zero — all the
 * awkward parts stay here, in one tested function.
 */
export interface PlacedBox {
  x: number
  y: number
  w: number
  h: number
}

export interface Placement {
  x: number
  y: number
  width: number
  height: number
  /** degrees, to undo the page's own rotation so the stamp sits upright */
  rotate: number
}

/**
 * Where to draw, in the page's own coordinates.
 *
 * pdf-lib draws into unrotated user space with the origin at the bottom left,
 * while a reader sees the page after /Rotate has been applied, with the origin
 * at the top left. This converts between the two.
 */
export function placeImage(page: PDFPage, box: PlacedBox): Placement {
  const { x: bx, y: by, width: mw, height: mh } = page.getCropBox()
  const angle = ((page.getRotation().angle % 360) + 360) % 360
  const turn = Math.round(angle / 90) * 90

  // the page as seen: a quarter turn swaps its width and height
  const sideways = turn === 90 || turn === 270
  const vw = sideways ? mh : mw
  const vh = sideways ? mw : mh

  const left = box.x * vw
  const top = box.y * vh
  const width = box.w * vw
  const height = box.h * vh

  if (turn === 90) return { x: bx + top + height, y: by + left, width, height, rotate: 90 }
  if (turn === 180) return { x: bx + mw - left, y: by + top + height, width, height, rotate: 180 }
  if (turn === 270) {
    return { x: bx + mw - top - height, y: by + mh - left, width, height, rotate: 270 }
  }
  return { x: bx + left, y: by + mh - top - height, width, height, rotate: 0 }
}

/**
 * The largest box of the picture's own shape inside the one it was given, in the
 * middle of it. The preview shows the picture that way, and pages of another
 * shape would stretch it otherwise.
 */
export function keepShape(page: PDFPage, box: PlacedBox, aspect: number): PlacedBox {
  const { width, height } = placeImage(page, box)
  if (!(width > 0 && height > 0 && aspect > 0)) return box
  const w = box.w * Math.min(1, (height * aspect) / width)
  const h = box.h * Math.min(1, width / aspect / height)
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

export interface PlacedImageOptions {
  png: ArrayBuffer
  /** 0-based page index to the box it gets; pages left out are untouched */
  boxes: Record<number, PlacedBox>
  opacity?: number
  suffix: string
}

/** Draws an image at an exact spot on chosen pages, upright whatever the page rotation. */
export async function stampImageAt(file: File, options: PlacedImageOptions): Promise<OutputFile> {
  const { degrees } = await pdfLib()
  const doc = await loadPdf(file)
  const image = await doc.embedPng(options.png)
  const pages = doc.getPages()
  let placed = 0

  pages.forEach((page, index) => {
    const box = options.boxes[index]
    if (!box) return
    const spot = placeImage(page, keepShape(page, box, image.width / image.height))
    page.drawImage(image, {
      x: spot.x,
      y: spot.y,
      width: spot.width,
      height: spot.height,
      rotate: degrees(spot.rotate),
      opacity: options.opacity ?? 1,
    })
    placed++
  })

  return {
    file: await savePdf(doc, `${baseName(file.name)}${options.suffix}.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${placed} of ${pages.length} pp`,
  }
}

/** Replaces {n}, {total} and {date} in header, footer and page-number templates. */
export function fillTemplate(template: string, pageNumber: number, pageCount: number) {
  return template
    .replaceAll('{n}', String(pageNumber))
    .replaceAll('{total}', String(pageCount))
    .replaceAll('{date}', new Date().toLocaleDateString())
}
