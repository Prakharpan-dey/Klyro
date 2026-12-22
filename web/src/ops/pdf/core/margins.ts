import type { PDFArray, PDFDict, PDFDocument, PDFObject, PDFPageLeaf, PDFRef } from 'pdf-lib'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, PdfLoadError, pdfLib, savePdf } from './load'
import { mmToPt } from './stamp'
import { readAnnotations } from './walk'

export type Lib = Awaited<ReturnType<typeof pdfLib>>

/** The longest side a PDF page may have, in points. */
export const MAX_SIDE = 14_400

/* ---------- geometry shared with the other page tools ---------- */

/** [a b c d e f], as PDF writes it: x' = ax + cy + e, y' = bx + dy + f */
export type Matrix = [number, number, number, number, number, number]

/** `first`, then `second`. */
export function multiply(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first
  const [A, B, C, D, E, F] = second
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ]
}

export function applyPoint([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] {
  return [a * x + c * y + e, b * x + d * y + f]
}

/** The upright rectangle around a transformed one: [left, bottom, right, top]. */
export function applyRect(m: Matrix, [x0, y0, x1, y1]: number[]): number[] {
  const corners = [
    applyPoint(m, x0, y0),
    applyPoint(m, x1, y0),
    applyPoint(m, x0, y1),
    applyPoint(m, x1, y1),
  ]
  const xs = corners.map((p) => p[0])
  const ys = corners.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** A number as a content stream wants it: no exponents, no long tails. */
export const num = (n: number) => String(Number(n.toFixed(5)))

export function numbersIn(lib: Lib, value: PDFObject | undefined): number[] | undefined {
  if (!(value instanceof lib.PDFArray)) return undefined
  const out: number[] = []
  for (let i = 0; i < value.size(); i++) {
    const n = value.lookup(i)
    if (!(n instanceof lib.PDFNumber)) return undefined
    out.push(n.asNumber())
  }
  return out
}

export interface PageFrame {
  /** what the reader sees of the page, in the page's own coordinates */
  x: number
  y: number
  width: number
  height: number
  /** quarter turns clockwise */
  turns: number
  /** points per page unit; 1 on nearly every page ever made */
  unit: number
}

/** The visible part of a page and which way up it is, read the way viewers read it. */
export function pageFrame(lib: Lib, leaf: PDFPageLeaf): PageFrame {
  const { context } = leaf
  const inherited = (key: string) =>
    context.lookup(leaf.getInheritableAttribute(lib.PDFName.of(key)))
  const box = (key: string) => {
    const n = numbersIn(lib, inherited(key))
    if (n?.length !== 4) return undefined
    const [x0, x1] = [Math.min(n[0], n[2]), Math.max(n[0], n[2])]
    const [y0, y1] = [Math.min(n[1], n[3]), Math.max(n[1], n[3])]
    return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : undefined
  }
  const media = box('MediaBox') ?? [0, 0, 612, 792]
  const crop = box('CropBox') ?? media
  const seen = [
    Math.max(media[0], crop[0]),
    Math.max(media[1], crop[1]),
    Math.min(media[2], crop[2]),
    Math.min(media[3], crop[3]),
  ]
  const [x0, y0, x1, y1] = seen[2] > seen[0] && seen[3] > seen[1] ? seen : media

  const rotate = inherited('Rotate')
  const angle = rotate instanceof lib.PDFNumber ? rotate.asNumber() : 0
  const userUnit = leaf.lookup(lib.PDFName.of('UserUnit'))
  const unit = userUnit instanceof lib.PDFNumber ? userUnit.asNumber() : 1
  return {
    x: x0,
    y: y0,
    width: x1 - x0,
    height: y1 - y0,
    turns: angle % 90 === 0 ? (((angle / 90) % 4) + 4) % 4 : 0,
    unit: unit > 0 ? unit : 1,
  }
}

export interface Size {
  width: number
  height: number
}

/** The page as the reader sees it, in points. */
export function frameSize({ width, height, turns, unit }: PageFrame): Size {
  return turns % 2
    ? { width: height * unit, height: width * unit }
    : { width: width * unit, height: height * unit }
}

/** The document and its pages, or a plain message when the page list is broken. */
export async function loadPages(file: File) {
  const doc = await loadPdf(file)
  const lib = await pdfLib()
  try {
    const pages = doc.getPages().map((page) => ({ leaf: page.node, ref: page.ref }))
    if (pages.length) return { doc, lib, pages }
  } catch {
    // reported below, in words that mean something
  }
  throw new PdfLoadError(`${file.name} has no pages that can be read. Try Repair first`)
}

export async function readPageSizes(file: File): Promise<Size[]> {
  const { lib, pages } = await loadPages(file)
  return pages.map(({ leaf }) => frameSize(pageFrame(lib, leaf)))
}

/* ---------- moving what is not page content ---------- */

/** Moves an annotation's own coordinates; its appearance follows its rectangle. */
export function moveAnnotation(lib: Lib, dict: PDFDict, m: Matrix) {
  const { PDFArray, PDFName } = lib
  const { context } = dict
  const rect = numbersIn(lib, dict.lookup(PDFName.of('Rect')))
  if (rect?.length === 4) dict.set(PDFName.of('Rect'), context.obj(applyRect(m, rect)))

  const points = (value: PDFObject | undefined) => {
    const n = numbersIn(lib, value)
    if (!n) return undefined
    const out: number[] = []
    for (let i = 0; i + 1 < n.length; i += 2) out.push(...applyPoint(m, n[i], n[i + 1]))
    return context.obj(out)
  }
  for (const key of ['QuadPoints', 'Vertices', 'L', 'CL']) {
    const moved = points(dict.lookup(PDFName.of(key)))
    if (moved) dict.set(PDFName.of(key), moved)
  }
  const strokes = dict.lookup(PDFName.of('InkList'))
  if (strokes instanceof PDFArray) {
    const moved = context.obj([])
    for (let i = 0; i < strokes.size(); i++) {
      moved.push(points(strokes.lookup(i)) ?? strokes.get(i))
    }
    dict.set(PDFName.of('InkList'), moved)
  }
  const scale = Math.hypot(m[0], m[1])
  const inset = numbersIn(lib, dict.lookup(PDFName.of('RD')))
  if (inset) dict.set(PDFName.of('RD'), context.obj(inset.map((n) => n * scale)))
}

const DESTINATIONS = new Set(['XYZ', 'Fit', 'FitB', 'FitH', 'FitBH', 'FitV', 'FitBV', 'FitR'])

/**
 * Visits every "go to this page, at this spot" array in the file: in links,
 * bookmarks and named destinations alike.
 */
export function eachDestination(
  lib: Lib,
  doc: PDFDocument,
  visit: (target: PDFArray, page: PDFRef, kind: string) => void,
) {
  const { PDFArray, PDFDict, PDFName, PDFRef, PDFStream } = lib
  const seen = new Set<PDFObject>()
  const queue: PDFObject[] = doc.context.enumerateIndirectObjects().map(([, object]) => object)
  while (queue.length) {
    const object = queue.pop()!
    if (object instanceof PDFStream) {
      queue.push(object.dict)
    } else if (object instanceof PDFDict) {
      if (seen.has(object)) continue
      seen.add(object)
      for (const value of object.values()) queue.push(value)
    } else if (object instanceof PDFArray) {
      if (seen.has(object)) continue
      seen.add(object)
      const page = object.size() > 1 ? object.get(0) : undefined
      const kind = object.size() > 1 ? object.get(1) : undefined
      if (
        page instanceof PDFRef &&
        kind instanceof PDFName &&
        DESTINATIONS.has(kind.decodeText())
      ) {
        visit(object, page, kind.decodeText())
      } else {
        for (const value of object.asArray()) queue.push(value)
      }
    }
  }
}

/* ---------- the tool ---------- */

export interface MarginParams {
  /** 'grow' makes the page larger; 'shrink' keeps the paper and scales the content */
  mode: 'grow' | 'shrink'
  /** millimetres, on the sides as the reader sees them */
  top: number
  right: number
  bottom: number
  left: number
  /** extra on the inside edge: left on odd pages, right on even ones */
  binding: number
}

/** Room left on the paper below which there is nothing useful to shrink into. */
const LEAST_ROOM = 20

function sides(params: MarginParams, index: number) {
  const inner = mmToPt(params.binding)
  return {
    top: mmToPt(params.top),
    right: mmToPt(params.right) + (index % 2 ? inner : 0),
    bottom: mmToPt(params.bottom),
    left: mmToPt(params.left) + (index % 2 ? 0 : inner),
  }
}

/** What is wrong with these margins for a page of this size, if anything. */
export function marginProblem(size: Size, params: MarginParams, index: number): string | undefined {
  const { top, right, bottom, left } = sides(params, index)
  if (params.mode === 'shrink') {
    if (size.width - left - right < LEAST_ROOM || size.height - top - bottom < LEAST_ROOM) {
      return `Those margins leave no room for the content of page ${index + 1}`
    }
  } else if (size.width + left + right > MAX_SIDE || size.height + top + bottom > MAX_SIDE) {
    return `Page ${index + 1} would be larger than a PDF page can be (5,080 mm)`
  }
  return undefined
}

/**
 * The new paper and where the old page goes on it, as fractions from the top
 * left. The preview draws this and the file is written from it, so the two
 * cannot disagree.
 */
export function marginLayout(size: Size, params: MarginParams, index: number) {
  const { top, right, bottom, left } = sides(params, index)
  if (params.mode === 'grow') {
    const width = size.width + left + right
    const height = size.height + top + bottom
    return {
      width,
      height,
      page: {
        x: left / width,
        y: top / height,
        w: size.width / width,
        h: size.height / height,
      },
    }
  }
  const roomW = Math.max(1, size.width - left - right)
  const roomH = Math.max(1, size.height - top - bottom)
  const scale = Math.min(roomW / size.width, roomH / size.height)
  return {
    ...size,
    page: {
      x: (left + (roomW - size.width * scale) / 2) / size.width,
      y: (top + (roomH - size.height * scale) / 2) / size.height,
      w: scale,
      h: scale,
    },
  }
}

/**
 * Pattern fills are anchored to the page, not to the content around them, so
 * scaling the content leaves them behind unless they are moved as well.
 */
function movePatterns(lib: Lib, leaf: PDFPageLeaf, m: Matrix, done: Map<string, PDFRef>) {
  const { PDFDict, PDFName, PDFRawStream } = lib
  const { context } = leaf
  const resources = leaf.Resources()
  const patterns = resources?.lookup(PDFName.of('Pattern'))
  if (!resources || !(patterns instanceof PDFDict) || !patterns.keys().length) return

  const raw = leaf.getInheritableAttribute(PDFName.of('Resources'))
  const key = raw instanceof lib.PDFRef ? `${raw.tag} ${m.join(' ')}` : ''
  let ref = key ? done.get(key) : undefined
  if (!ref) {
    const moved = context.obj({})
    for (const [name, value] of patterns.entries()) {
      const pattern = context.lookup(value)
      const source =
        pattern instanceof PDFRawStream
          ? pattern.dict
          : pattern instanceof PDFDict
            ? pattern
            : undefined
      if (!source) {
        moved.set(name, value)
        continue
      }
      const dict = source.clone()
      const own = numbersIn(lib, source.lookup(PDFName.of('Matrix')))
      const matrix = (own?.length === 6 ? own : [1, 0, 0, 1, 0, 0]) as Matrix
      dict.set(PDFName.of('Matrix'), context.obj(multiply(matrix, m)))
      moved.set(
        name,
        context.register(
          pattern instanceof PDFRawStream ? PDFRawStream.of(dict, pattern.contents) : dict,
        ),
      )
    }
    const copy = resources.clone()
    copy.set(PDFName.of('Pattern'), moved)
    ref = context.register(copy)
    if (key) done.set(key, ref)
  }
  leaf.set(PDFName.of('Resources'), ref)
}

/** Text typed into a field later should match the size of the text around it. */
function scaleFieldText(lib: Lib, widget: PDFDict, scale: number) {
  const { PDFDict, PDFHexString, PDFName, PDFString } = lib
  let holder: PDFObject | undefined = widget
  for (let depth = 0; holder instanceof PDFDict && depth < 32; depth++) {
    const style = holder.lookup(PDFName.of('DA'))
    if (style instanceof PDFString || style instanceof PDFHexString) {
      const text = style instanceof PDFString ? style.asString() : style.decodeText()
      const scaled = text.replace(/(\d*\.?\d+)(\s+Tf)/, (_, size: string, rest: string) =>
        num(Number(size) * scale).concat(rest),
      )
      widget.set(PDFName.of('DA'), PDFString.of(scaled))
      return
    }
    holder = holder.lookup(PDFName.of('Parent'))
  }
}

export async function addMargins(file: File, params: MarginParams): Promise<OutputFile> {
  const values = [params.top, params.right, params.bottom, params.left, params.binding]
  if (!values.every((n) => Number.isFinite(n) && n >= 0)) {
    throw new Error('Margins must be 0 mm or more')
  }
  const { doc, lib, pages } = await loadPages(file)
  const { PDFArray, PDFName } = lib
  const { context } = doc
  const moves = new Map<PDFRef, Matrix>()
  const patterns = new Map<string, PDFRef>()
  const end = context.register(context.flateStream('\nQ\n'))

  pages.forEach(({ leaf, ref }, index) => {
    // a damaged file can list one page twice; it can only be changed once
    if (moves.has(ref)) return
    const frame = pageFrame(lib, leaf)
    const size = frameSize(frame)
    const problem = marginProblem(size, params, index)
    if (problem) throw new Error(problem)

    const { x, y, width, height, turns, unit } = frame
    const layout = marginLayout(size, params, index)
    const { page } = layout
    // space on each side as seen, clockwise from the top, in page units
    const seen = [
      page.y * layout.height,
      (1 - page.x - page.w) * layout.width,
      (1 - page.y - page.h) * layout.height,
      page.x * layout.width,
    ].map((n) => n / unit)
    // a page shown turned clockwise has its own top further round
    const [top, right, bottom, left] = seen.map((_, side) => seen[(side + turns) % 4])

    const grow = params.mode === 'grow'
    const scale = grow ? 1 : page.w
    const m: Matrix = grow
      ? [1, 0, 0, 1, 0, 0]
      : [scale, 0, 0, scale, x + left - x * scale, y + bottom - y * scale]
    moves.set(ref, m)

    const box = grow
      ? [x - left, y - bottom, x + width + right, y + height + top]
      : [x, y, x + width, y + height]
    for (const key of ['MediaBox', 'CropBox']) leaf.set(PDFName.of(key), context.obj(box))
    // these described the old paper; left alone, a printer would trim back to it
    for (const key of ['BleedBox', 'TrimBox', 'ArtBox']) leaf.delete(PDFName.of(key))

    const raw = leaf.get(PDFName.of('Contents'))
    const contents = context.lookup(raw)
    if (raw && contents) {
      // whatever was cropped away must not show up in the new space
      const clip = `${[x, y, width, height].map(num).join(' ')} re W n`
      const place = grow ? '' : `${m.map(num).join(' ')} cm `
      const start = context.register(context.flateStream(`q ${place}${clip}\n`))
      const parts = contents instanceof PDFArray ? contents.asArray() : [raw]
      leaf.set(PDFName.of('Contents'), context.obj([start, ...parts, end]))
    }
    if (!grow) movePatterns(lib, leaf, m, patterns)
  })

  if (params.mode === 'shrink') {
    const done = new Set<PDFDict>()
    for (const { dict, page, subtype } of await readAnnotations(doc)) {
      const m = moves.get(pages[page].ref)
      if (!m || done.has(dict)) continue
      done.add(dict)
      moveAnnotation(lib, dict, m)
      if (subtype === 'Widget') scaleFieldText(lib, dict, m[0])
    }
    eachDestination(lib, doc, (target, page, kind) => {
      const m = moves.get(page)
      if (!m) return
      const move = (at: number, axis: 0 | 1) => {
        const value = at < target.size() ? target.lookup(at) : undefined
        if (!(value instanceof lib.PDFNumber)) return
        const moved = value.asNumber() * m[0] + m[4 + axis]
        target.set(at, lib.PDFNumber.of(moved))
      }
      if (kind === 'FitH' || kind === 'FitBH') move(2, 1)
      else if (kind === 'FitV' || kind === 'FitBV') move(2, 0)
      else if (kind === 'XYZ' || kind === 'FitR') {
        move(2, 0)
        move(3, 1)
        if (kind === 'FitR') {
          move(4, 0)
          move(5, 1)
        }
      }
    })
  }

  return {
    file: await savePdf(doc, `${baseName(file.name)}-margins.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${pages.length} pp`,
  }
}
