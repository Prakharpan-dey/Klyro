import type { PDFName, PDFPage, PDFRef } from 'pdf-lib'
import { decodeImage, encodeImage } from '@/ops/image/engine/raster'
import { jpegOrientation } from '@/ops/image/formats/exif'
import type { Raster } from '@/ops/image/engine/pixels'
import { rasterizeSvg, svgSize } from '@/ops/image/formats/svg'
import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'

/**
 * Something behind the page rather than on it.
 *
 * A PDF paints its content streams in order, so a stream put in front of the
 * page's own ends up underneath everything the page draws.
 */

export type PictureFit = 'cover' | 'contain' | 'stretch'

/** A picture in one of the two formats a PDF can hold as it is. */
export interface PreparedPicture {
  blob: Blob
  kind: 'jpg' | 'png'
  width: number
  height: number
}

export type Backdrop =
  | { kind: 'colour'; colour: string }
  | { kind: 'picture'; picture: PreparedPicture; fit: PictureFit }

export interface BackgroundParams {
  backdrop: Backdrop
  /** 0 to 1 */
  opacity: number
  /** 0-based pages; every page when omitted */
  pages?: number[]
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The part of the page a reader shows, in the page's own coordinates. */
export function visibleBox(page: PDFPage): Box {
  const upright = ({ x, y, width, height }: Box) => ({
    left: Math.min(x, x + width),
    bottom: Math.min(y, y + height),
    right: Math.max(x, x + width),
    top: Math.max(y, y + height),
  })
  const media = upright(page.getMediaBox())
  const crop = upright(page.getCropBox())
  // a crop box may stick out past the paper; readers only show what is on it
  const left = Math.max(media.left, crop.left)
  const bottom = Math.max(media.bottom, crop.bottom)
  const right = Math.min(media.right, crop.right)
  const top = Math.min(media.top, crop.top)
  if (right <= left || top <= bottom) {
    return {
      x: media.left,
      y: media.bottom,
      width: media.right - media.left,
      height: media.top - media.bottom,
    }
  }
  return { x: left, y: bottom, width: right - left, height: top - bottom }
}

export type Matrix = [number, number, number, number, number, number]

export interface PageView {
  /** the page as the reader sees it, page rotation already applied */
  width: number
  height: number
  /**
   * Carries a point measured from the bottom left of what the reader sees into
   * the page's own coordinates, so drawing after it comes out upright.
   */
  matrix: Matrix
}

export function pageView(page: PDFPage): PageView {
  const { x, y, width, height } = visibleBox(page)
  const turn = (((Math.round(page.getRotation().angle / 90) * 90) % 360) + 360) % 360
  if (turn === 90) return { width: height, height: width, matrix: [0, 1, -1, 0, x + width, y] }
  if (turn === 180) return { width, height, matrix: [-1, 0, 0, -1, x + width, y + height] }
  if (turn === 270) return { width: height, height: width, matrix: [0, -1, 1, 0, x, y + height] }
  return { width, height, matrix: [1, 0, 0, 1, x, y] }
}

/** Where a picture goes on a page of the given size, measured from the bottom left. */
export function fitPicture(
  picture: { width: number; height: number },
  page: { width: number; height: number },
  fit: PictureFit,
): Box {
  if (fit === 'stretch') return { x: 0, y: 0, width: page.width, height: page.height }
  const across = page.width / picture.width
  const down = page.height / picture.height
  const scale = fit === 'cover' ? Math.max(across, down) : Math.min(across, down)
  const width = picture.width * scale
  const height = picture.height * scale
  return { x: (page.width - width) / 2, y: (page.height - height) / 2, width, height }
}

/** Numbers as a content stream wants them: plain decimals, never 1e-7. */
export const pdfNumber = (value: number) => String(Number(value.toFixed(4)))

type ResourceKind = 'XObject' | 'ExtGState'

/** Gives this page a resource of its own, and returns the name to call it by. */
export async function addResource(
  page: PDFPage,
  kind: ResourceKind,
  tag: string,
  ref: PDFRef,
): Promise<PDFName> {
  const { PDFDict, PDFName } = await pdfLib()
  const { context } = page.doc
  // pages often share one resource dictionary; copying it keeps the change here
  const resources = page.node.Resources()?.clone(context) ?? context.obj({})
  const current = resources.lookup(PDFName.of(kind))
  const group = current instanceof PDFDict ? current.clone(context) : context.obj({})
  const name = group.uniqueKey(tag)
  group.set(name, ref)
  resources.set(PDFName.of(kind), group)
  page.node.set(PDFName.of('Resources'), resources)
  return name
}

/** Puts a content stream underneath whatever the page already draws. */
export async function drawBehind(page: PDFPage, operators: string) {
  const { PDFArray, PDFName } = await pdfLib()
  const { context } = page.doc
  const key = PDFName.of('Contents')
  const current = page.node.get(key)
  const resolved = context.lookup(current)

  // a new array each time: two pages may point at the same one
  const streams = PDFArray.withContext(context)
  streams.push(context.register(context.flateStream(operators)))
  if (resolved instanceof PDFArray) {
    for (let i = 0; i < resolved.size(); i++) streams.push(resolved.get(i))
  } else if (current && resolved) {
    streams.push(current)
  }
  page.node.set(key, streams)
}

function rgb(hex: string) {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1]
  if (!value) throw new Error('Pick a colour first')
  return [0, 2, 4].map((i) => pdfNumber(parseInt(value.slice(i, i + 2), 16) / 255)).join(' ')
}

export async function addBackground(file: File, params: BackgroundParams): Promise<OutputFile> {
  const doc = await loadPdf(file)
  const { context } = doc
  const { backdrop } = params
  const pages = doc.getPages()
  const targets = [...new Set(params.pages ?? pages.keys())].filter((i) => i in pages)
  if (!targets.length) {
    throw new Error(`it has ${pages.length} pp, so none of the chosen pages are in it`)
  }

  let image: Awaited<ReturnType<typeof doc.embedPng>> | undefined
  if (backdrop.kind === 'picture') {
    const bytes = await backdrop.picture.blob.arrayBuffer()
    image = backdrop.picture.kind === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes)
  }
  const opacity = Math.min(1, Math.max(0, params.opacity))
  const state =
    opacity < 1
      ? context.register(context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity }))
      : undefined

  for (const index of targets) {
    const page = pages[index]
    const { width, height, matrix } = pageView(page)
    const lines = ['q']
    if (state) lines.push(`${await addResource(page, 'ExtGState', 'BackGs', state)} gs`)
    lines.push(`${matrix.map(pdfNumber).join(' ')} cm`)
    const sheet = `0 0 ${pdfNumber(width)} ${pdfNumber(height)} re`

    if (backdrop.kind === 'colour') {
      lines.push(`${rgb(backdrop.colour)} rg`, sheet, 'f')
    } else if (image) {
      const at = fitPicture(image, { width, height }, backdrop.fit)
      const name = await addResource(page, 'XObject', 'BackIm', image.ref)
      // the clip keeps the overhang of a covering picture off the hidden margins
      lines.push(sheet, 'W n')
      lines.push(`${[at.width, 0, 0, at.height, at.x, at.y].map(pdfNumber).join(' ')} cm`)
      lines.push(`${name} Do`)
    }
    lines.push('Q', '')
    await drawBehind(page, lines.join('\n'))
  }

  return {
    file: await savePdf(doc, `${baseName(file.name)}-background.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${targets.length} of ${pages.length} pp`,
  }
}

/** Share of the pixels that nothing shows through. */
export function opaqueShare(rgba: Uint8ClampedArray): number {
  let solid = 0
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 250) solid++
  return rgba.length ? solid / (rgba.length / 4) : 0
}

/** Above this a page has painted its own paper, and a background is as good as gone. */
const COVERED = 0.9

/**
 * Pages that paint over their whole area, as scans and some exports do.
 * Each is drawn small on nothing, and what is left see-through is measured.
 */
export async function findCoveredPages(
  file: File,
  pages?: number[],
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<number[]> {
  const doc = await openPdf(file)
  try {
    const targets = pages ?? Array.from({ length: doc.numPages }, (_, i) => i)
    const covered: number[] = []
    for (const [i, index] of targets.entries()) {
      signal?.throwIfAborted()
      if (index >= doc.numPages) continue
      onProgress?.(i, targets.length, `${file.name} · checking page ${index + 1}`)
      const canvas = await renderPage(doc, index, 0.25, 'transparent')
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      canvas.width = 0
      canvas.height = 0
      if (opaqueShare(data) > COVERED) covered.push(index)
    }
    return covered
  } finally {
    await closePdf(doc)
  }
}

function hasTransparency({ data }: Raster) {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

const isSvg = (file: File) => file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)

/**
 * Any picture the site reads, as one a PDF can hold, no larger than asked.
 * A phone photo is several times sharper than a printed page can show, and
 * embedding it whole is what makes a PDF balloon.
 */
export async function preparePicture(
  file: File,
  options: { maxSide: number; png?: boolean },
): Promise<PreparedPicture> {
  const { maxSide, png = false } = options
  try {
    let source: File = file
    if (isSvg(file)) {
      const natural = svgSize(await file.text())
      const scale = maxSide / Math.max(natural.width, natural.height)
      const drawn = await rasterizeSvg(file, {
        format: 'image/png',
        size: { mode: 'scale', scale },
      })
      source = drawn.file
    }
    const { raster, sourceWidth, sourceHeight } = await decodeImage(source, maxSide)
    const { width, height } = raster
    const whole = sourceWidth === width && sourceHeight === height

    // a JPEG already the right size and the right way up loses nothing if kept
    if (!png && whole && source.type === 'image/jpeg') {
      const bytes = new Uint8Array(await source.arrayBuffer())
      if (jpegOrientation(bytes) === 1) return { blob: source, kind: 'jpg', width, height }
    }
    if (png || hasTransparency(raster)) {
      return { blob: await encodeImage(raster, 'image/png'), kind: 'png', width, height }
    }
    return { blob: await encodeImage(raster, 'image/jpeg', 0.9), kind: 'jpg', width, height }
  } catch {
    // decoders speak of markers and codecs; the person only needs to know which file
    throw new Error(`${file.name} could not be read as a picture. It may be damaged.`)
  }
}
