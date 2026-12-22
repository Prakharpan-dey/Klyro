import type { PDFDocument } from 'pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { OutputFile, Progress } from '@/ops/types'
import { addResource, pageView, pdfNumber } from '../stamps/background'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'

/**
 * Straightening tilted scans.
 *
 * Seen along the direction of its lines, a page of text is stripes: rows full
 * of ink, then rows with none. Seen even slightly off that direction the
 * stripes smear into each other. So each page is measured at many angles, and
 * the one with the sharpest stripes is the tilt.
 *
 * Every angle here is a turn in degrees, clockwise positive: the turn that
 * makes the page level, not the tilt it arrived with.
 */

/** Furthest tilt looked for, and furthest a page can be turned by hand. */
export const MAX_TURN = 10
/** Below this a page counts as straight and is left exactly as it is. */
export const STRAIGHT = 0.15

export interface GreyRaster {
  /** one byte per pixel, 0 black */
  data: Uint8Array | Uint8ClampedArray
  width: number
  height: number
}

export interface Skew {
  /** the turn that levels the page; 0 when `sure` is false */
  turn: number
  /** false when no clear lines of text were found */
  sure: boolean
}

/**
 * How far the best angle must stand out from the usual one. Lines of text
 * stand out by tens of times; grain and photos stay under five.
 */
const CLEAR = 6

const UNSURE: Skew = { turn: 0, sure: false }

/**
 * Marks of ink, as pixels clearly darker than what is around them.
 *
 * Comparing with the surroundings rather than with one fixed level is what
 * keeps grey paper, a shadow in the gutter or a dark photo from counting as
 * one solid block of ink.
 */
function findInk({ data, width, height }: GreyRaster): { xs: Float32Array; ys: Float32Array } {
  const radius = Math.max(6, Math.round(Math.max(width, height) / 60))
  const stride = width + 1
  const sums = new Float64Array(stride * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += data[y * width + x]
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row
    }
  }

  const xs: number[] = []
  const ys: number[] = []
  // the outer edge of a scan is where the scanner's own shadow sits
  const edgeX = Math.round(width * 0.03)
  const edgeY = Math.round(height * 0.03)
  for (let y = edgeY; y < height - edgeY; y++) {
    const top = Math.max(0, y - radius)
    const bottom = Math.min(height, y + radius + 1)
    for (let x = edgeX; x < width - edgeX; x++) {
      const left = Math.max(0, x - radius)
      const right = Math.min(width, x + radius + 1)
      const total =
        sums[bottom * stride + right] -
        sums[top * stride + right] -
        sums[bottom * stride + left] +
        sums[top * stride + left]
      const mean = total / ((bottom - top) * (right - left))
      if (data[y * width + x] < mean * 0.82 - 4) {
        xs.push(x - width / 2)
        ys.push(y - height / 2)
      }
    }
  }
  return { xs: Float32Array.from(xs), ys: Float32Array.from(ys) }
}

/** Finds the turn that levels a page, from a small grey picture of it. */
export function detectSkew(grey: GreyRaster, limit = MAX_TURN): Skew {
  const { width, height } = grey
  if (width < 40 || height < 40) return UNSURE
  const { xs, ys } = findInk(grey)
  const share = xs.length / (width * height)
  // nothing printed, or noise all over
  if (xs.length < 200 || share < 0.0008 || share > 0.45) return UNSURE

  const offset = Math.ceil(Math.hypot(width, height) / 2) + 2
  const rows = new Float64Array(offset * 2 + 2)

  /** how sharply ink and blank rows alternate, and over how many rows */
  const measure = (turn: number) => {
    const rad = (turn * Math.PI) / 180
    const sin = Math.sin(rad)
    const cos = Math.cos(rad)
    rows.fill(0)
    for (let i = 0; i < xs.length; i++) {
      // split between the two nearest rows, so no angle gains from the pixel grid
      const at = xs[i] * sin + ys[i] * cos + offset
      const row = Math.floor(at)
      rows[row] += 1 - (at - row)
      rows[row + 1] += at - row
    }
    let score = 0
    let fourth = 0
    for (let i = 2; i < rows.length; i++) {
      // two rows apart: neighbours already share ink through the split above
      const step = (rows[i] - rows[i - 2]) ** 2
      score += step
      fourth += step * step
    }
    return { score, spread: fourth ? (score * score) / fourth : 0 }
  }

  const COARSE = 0.25
  const steps = Math.round(limit / COARSE)
  const scores: number[] = []
  let best = 0
  for (let i = -steps; i <= steps; i++) {
    const { score } = measure(i * COARSE)
    scores.push(score)
    if (score > scores[best]) best = scores.length - 1
  }
  // the sharpest view at the very end of the range means the real one is beyond it
  if (best === 0 || best === scores.length - 1) return UNSURE
  const typical = [...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)]

  const FINE = 0.05
  let turn = (best - steps) * COARSE
  let top = scores[best]
  const centre = turn
  for (let i = -5; i <= 5; i++) {
    const candidate = centre + i * FINE
    const { score } = measure(candidate)
    if (score > top) {
      top = score
      turn = candidate
    }
  }

  // Text is stripes at one angle and a blur at the rest. A photo is a blur at
  // all of them, and a lone rule or horizon is sharp in only a row or two.
  if (top < typical * CLEAR || measure(turn).spread < 10) return UNSURE
  return { turn: Math.round(turn * 100) / 100 + 0, sure: true }
}

export function toGrey(rgba: Uint8ClampedArray, width: number, height: number): GreyRaster {
  const data = new Uint8ClampedArray(width * height)
  for (let i = 0; i < data.length; i++) {
    data[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
  }
  return { data, width, height }
}

export interface PageSkew extends Skew {
  /** has text that can be selected now and could not be after straightening */
  hasText: boolean
}

async function openScan(file: File): Promise<PDFDocumentProxy> {
  try {
    return await openPdf(file)
  } catch (err) {
    if (err instanceof Error && err.name === 'PasswordException') {
      throw new Error(
        `${file.name} is password protected. Save an unlocked copy with Decrypt first`,
      )
    }
    throw err
  }
}

/** Longer side of the picture a page is measured on. */
const MEASURE_SIDE = 1200

/**
 * Measures every page not already in `known`, handing each result over as it
 * is found, so a long file shows progress and a stopped one keeps what it has.
 */
export async function findSkew(
  file: File,
  options: {
    known?: Record<number, PageSkew>
    onPage?: (index: number, found: PageSkew, total: number) => void
    onProgress?: Progress
    signal?: AbortSignal
  } = {},
): Promise<PageSkew[]> {
  const { known = {}, onPage, onProgress, signal } = options
  const doc = await openScan(file)
  try {
    const all: PageSkew[] = []
    for (let i = 0; i < doc.numPages; i++) {
      signal?.throwIfAborted()
      if (known[i]) {
        all.push(known[i])
        continue
      }
      onProgress?.(i, doc.numPages, `Measuring page ${i + 1}`)
      const page = await doc.getPage(i + 1)
      const { width, height } = page.getViewport({ scale: 1 })
      const { items } = await page.getTextContent()
      const canvas = await renderPage(doc, i, MEASURE_SIDE / Math.max(width, height))
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      const grey = toGrey(data, canvas.width, canvas.height)
      canvas.width = 0
      canvas.height = 0
      const found = {
        ...detectSkew(grey),
        hasText: items.some((item) => 'str' in item && item.str.trim() !== ''),
      }
      all.push(found)
      signal?.throwIfAborted()
      onPage?.(i, found, doc.numPages)
      // let the page repaint and the stop button work between pages
      await new Promise((r) => setTimeout(r, 0))
    }
    return all
  } finally {
    await closePdf(doc)
  }
}

export const needsTurn = (turn: number) => Math.abs(turn) >= STRAIGHT

/** Past this many pixels browsers start refusing the canvas. */
const MAX_PIXELS = 60_000_000

/**
 * Replaces everything on a page with one picture covering what the reader
 * sees. Its boxes and rotation stay, so it prints at the same size and
 * bookmarks still point at it.
 */
export async function replaceWithPicture(doc: PDFDocument, index: number, jpeg: ArrayBuffer) {
  const { PDFName } = await pdfLib()
  const { context } = doc
  const page = doc.getPage(index)
  const image = await doc.embedJpg(jpeg)
  // links, comments and fields were drawn into the picture; left in place they
  // would show twice, at the old angle
  page.node.delete(PDFName.of('Annots'))
  page.node.set(PDFName.of('Resources'), context.obj({}))
  const name = await addResource(page, 'XObject', 'Scan', image.ref)
  const { width, height, matrix } = pageView(page)
  const operators = [
    'q',
    `${matrix.map(pdfNumber).join(' ')} cm`,
    `${pdfNumber(width)} 0 0 ${pdfNumber(height)} 0 0 cm`,
    `${name} Do`,
    'Q',
  ].join('\n')
  page.node.set(PDFName.of('Contents'), context.register(context.flateStream(operators)))
}

/** The page turned about its centre, on white, at its own size. */
function turnCanvas(source: HTMLCanvasElement, turn: number): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = source.width
  out.height = source.height
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(out.width / 2, out.height / 2)
  ctx.rotate((turn * Math.PI) / 180)
  ctx.drawImage(source, -out.width / 2, -out.height / 2)
  return out
}

export interface StraightenParams {
  /** one turn per page, in degrees clockwise */
  turns: number[]
  dpi: number
  /** JPEG quality, 0 to 1 */
  quality?: number
}

export async function straightenPdf(
  file: File,
  params: StraightenParams,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<OutputFile> {
  const { dpi, quality = 0.88 } = params
  const doc = await loadPdf(file)
  const total = doc.getPageCount()
  const targets = params.turns.flatMap((turn, i) => (i < total && needsTurn(turn) ? [i] : []))
  const name = `${baseName(file.name)}-straight.pdf`

  if (!targets.length) {
    return {
      file: new File([file], name, { type: 'application/pdf' }),
      sourceName: file.name,
      sourceSize: file.size,
      note: 'Already straight, nothing changed',
    }
  }

  const { PDFArray, PDFName } = await pdfLib()
  const source = await openScan(file)
  let reduced = false
  let flattened = 0
  try {
    for (const [i, index] of targets.entries()) {
      signal?.throwIfAborted()
      onProgress?.(i, targets.length, `Straightening page ${index + 1}`)
      const { width, height } = (await source.getPage(index + 1)).getViewport({ scale: 1 })
      let scale = dpi / 72
      if (width * height * scale * scale > MAX_PIXELS) {
        scale = Math.sqrt(MAX_PIXELS / (width * height))
        reduced = true
      }
      const straight = await renderPage(source, index, scale)
      const canvas = turnCanvas(straight, params.turns[index])
      straight.width = 0
      straight.height = 0
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      )
      canvas.width = 0
      canvas.height = 0
      if (!blob) throw new Error(`page ${index + 1} is too large to draw. Try a lower DPI.`)

      const extras = doc.getPage(index).node.lookup(PDFName.of('Annots'))
      if (extras instanceof PDFArray && extras.size()) flattened++
      await replaceWithPicture(doc, index, await blob.arrayBuffer())
      await new Promise((r) => setTimeout(r, 0))
    }
  } finally {
    await closePdf(source)
  }

  signal?.throwIfAborted()
  onProgress?.(targets.length, targets.length, 'Writing the PDF')
  const saved = await savePdf(doc, name)
  // the old pages are still in there, only out of reach; rewriting drops them
  const { collectGarbagePdf } = await import('../core/qpdf')
  const { file: tidy } = await collectGarbagePdf(saved)

  const warnings = [
    reduced && 'Very large pages were drawn at a lower DPI than you chose.',
    flattened &&
      `Links, comments or form fields on ${flattened} straightened page${flattened === 1 ? '' : 's'} are now part of the picture.`,
  ].filter(Boolean)
  return {
    file: new File([tidy], name, { type: 'application/pdf' }),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${targets.length} of ${total} pp straightened · ${dpi} dpi`,
    warning: warnings.length ? warnings.join(' ') : undefined,
  }
}
