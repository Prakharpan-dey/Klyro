import type { PDFImage, PDFPage } from 'pdf-lib'
import type { OutputFile, Progress } from '../types'
import { baseName } from '../names'
import { createCanvas, toBlob, type Context } from '../image/engine/pipeline'
import { pdfLib, savePdf } from '../pdf/core/load'
import { openFaces } from '../pdf/core/shape/faces'
import { hasHindi, keepDrawable, leftOut } from '../pdf/core/shape/letters'
import { openZip } from './ooxml'
import { SlideReader, type Picture } from './slides/draw'

interface Word {
  text: string
  x: number
  y: number
  size: number
  width: number
}

export interface PptxToPdfParams {
  /** pixels along the longer side of a page */
  side: number
  /** slides marked as hidden */
  hidden: boolean
}

/** An SVG in slides always comes with a PNG of the same, and that one is asked for. */
const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
}

/** "2, 3 and 7", and not a hundred of them. */
export function slideList(slides: Set<number>): string {
  const list = [...slides].sort((a, b) => a - b)
  const shown = list.slice(0, 8).map(String)
  if (list.length > 8) return `slides ${shown.join(', ')} and ${list.length - 8} more`
  if (list.length === 1) return `slide ${shown[0]}`
  return `slides ${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
}

export function missingNote(missing: Map<string, Set<number>>): string | undefined {
  if (!missing.size) return undefined
  const parts = [...missing].map(([what, slides]) => `${what} on ${slideList(slides)}`)
  return `Not drawn as in PowerPoint: ${parts.join('; ')}.`
}

export async function readDeck(file: File) {
  const zip = await openZip(file)
  const texts = new Map<string, string>()
  await Promise.all(
    Object.values(zip.files)
      .filter(
        (entry) =>
          !entry.dir && /\.(?:xml|rels)$/.test(entry.name) && entry.name.startsWith('ppt/'),
      )
      .map(async (entry) => texts.set(entry.name, await entry.async('string'))),
  )
  const reader = new SlideReader(texts, async (path): Promise<Picture | undefined> => {
    const type = TYPES[path.split('.').at(-1)?.toLowerCase() ?? '']
    const entry = zip.file(path)
    if (!type || !entry) return undefined
    const blob = new Blob([await entry.async('arraybuffer')], { type })
    const draw = await createImageBitmap(blob)
    return { draw, width: draw.width, height: draw.height }
  })
  return { reader, deck: reader.deck() }
}

/** One slide on a canvas whose longer side has this many pixels. */
export async function drawSlide(
  opened: Awaited<ReturnType<typeof readDeck>>,
  index: number,
  side: number,
  number = index + 1,
) {
  const { reader, deck } = opened
  const scale = side / Math.max(deck.width, deck.height)
  const canvas = createCanvas(
    Math.max(1, Math.round(deck.width * scale)),
    Math.max(1, Math.round(deck.height * scale)),
  )
  // each slide is read back once it is drawn, which takes long from a graphics card
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context
  ctx.scale(scale, scale)
  const placed = await reader.draw(ctx, deck, index, number)
  return { canvas, placed, scale }
}

export async function pptxToPdf(
  file: File,
  params: PptxToPdfParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  const opened = await readDeck(file)
  const { deck, reader } = opened
  const wanted = deck.slides.map((_, i) => i).filter((i) => params.hidden || !deck.slides[i].hidden)
  if (!deck.slides.length) throw new Error(`${file.name} has no slides in it.`)
  if (!wanted.length)
    throw new Error('Every slide in it is hidden. Switch on hidden slides to have them drawn.')
  const lib = await pdfLib()
  const doc = await lib.PDFDocument.create()
  let lost = ''
  const drawn: { page: PDFPage; picture: PDFImage; words: Word[] }[] = []
  for (const [i, index] of wanted.entries()) {
    onProgress?.(i, wanted.length, `Slide ${index + 1} of ${deck.slides.length}`)
    const { canvas, placed, scale } = await drawSlide(opened, index, params.side)
    const page = doc.addPage([deck.width, deck.height])
    const words = placed.flatMap(({ text, x, y, size, width }) => {
      const kept = keepDrawable(text, (signs) => (lost += signs))
      return kept.trim()
        ? { text: kept, x: x / scale, y: deck.height - y / scale, size: Math.max(1, size), width }
        : []
    })
    const picture = await doc.embedJpg(
      await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer(),
    )
    drawn.push({ page, picture, words })
  }

  // unseen words below each picture, for searching and copying
  const written = drawn.flatMap(({ words }) => words.map(({ text }) => text)).join('\n')
  // the slides themselves are drawn by now, and do not need this font
  const faces = await openFaces(doc, { regular: written }).catch(() => undefined)
  const latin = await doc.embedFont(lib.StandardFonts.Helvetica)
  const face = (faces ?? (await openFaces(doc, {}))).of(latin)
  for (const { page, picture, words } of drawn) {
    page.pushOperators(lib.setTextRenderingMode(lib.TextRenderingMode.Invisible))
    for (const { text, width, ...look } of words) {
      if (!faces && hasHindi(text)) continue
      // as wide as what is seen, so that marking or redacting it covers all of it
      const share = width / (face.widthOfTextAtSize(text.trimEnd(), look.size) || 1)
      const squeeze = Math.round(Math.min(5, Math.max(0.2, share)) * 1000) / 10
      page.pushOperators(lib.setCharacterSqueeze(squeeze))
      face.draw(page, text, look)
    }
    page.pushOperators(lib.setCharacterSqueeze(100))
    page.pushOperators(lib.setTextRenderingMode(lib.TextRenderingMode.Fill))
    page.drawImage(picture, { x: 0, y: 0, width: deck.width, height: deck.height })
  }
  faces?.finish()
  onProgress?.(wanted.length, wanted.length, 'Done')
  const left = deck.slides.length - wanted.length
  return {
    file: await savePdf(doc, `${baseName(file.name)}.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: [
      `${wanted.length} page${wanted.length === 1 ? '' : 's'}`,
      left ? `${left} hidden left out` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    warning:
      [
        missingNote(reader.missing),
        leftOut(lost) || (!faces && hasHindi(written))
          ? faces
            ? 'Text that is not in Latin or Hindi letters is drawn, but cannot be searched.'
            : 'The font for Hindi could not be loaded, so Hindi is drawn but cannot be searched.'
          : '',
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  }
}
