import type { PDFDict, PDFObject, PDFPageLeaf, PDFRawStream, PDFRef } from 'pdf-lib'
import { keepGood } from '../batch'
import type { OutputFile } from '../types'
import { baseName, savePdf } from './load'
import {
  applyPoint,
  eachDestination,
  frameSize,
  loadPages,
  MAX_SIDE,
  moveAnnotation,
  multiply,
  num,
  numbersIn,
  pageFrame,
  type Lib,
  type Matrix,
  type PageFrame,
  type Size,
} from './margins'
import {
  contentStreams,
  decodeContents,
  dropUnreachable,
  pagePicker,
  setPages,
  writeInherited,
} from './pagePicker'
import { mmToPt } from './stamp'
import { readAnnotations } from './walk'

/** keepGood for tools that write several files from each one they are given. */
export function keepGoodLists(
  files: File[],
  settled: PromiseSettledResult<OutputFile[]>[],
): OutputFile[] {
  const owners: File[] = []
  const flat: PromiseSettledResult<OutputFile>[] = []
  settled.forEach((result, i) => {
    const each =
      result.status === 'rejected'
        ? [result]
        : result.value.map((value) => ({ status: 'fulfilled' as const, value }))
    for (const one of each) {
      owners.push(files[i])
      flat.push(one)
    }
  })
  return keepGood(owners, flat)
}

/* ---------- odd and even ---------- */

export type OddEven = 'both' | 'odd' | 'even'

export async function splitOddEven(file: File, keep: OddEven): Promise<OutputFile[]> {
  const { doc, pages } = await loadPages(file)
  if (keep === 'even' && pages.length < 2) {
    throw new Error('It has one page, so there are no even pages to save')
  }
  const { pick } = await pagePicker(doc, pages)
  const results: OutputFile[] = []
  for (const which of ['odd', 'even'] as const) {
    if (keep !== 'both' && keep !== which) continue
    const indices = pages.map((_, i) => i).filter((i) => i % 2 === (which === 'odd' ? 0 : 1))
    if (!indices.length) {
      results[0].warning = 'This PDF has one page, so there is no file of even pages'
      continue
    }
    results.push({
      file: await savePdf(await pick(indices), `${baseName(file.name)}-${which}.pdf`),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${indices.length} pp`,
    })
  }
  return results
}

/* ---------- duplicates ---------- */

export const MAX_DUPLICATED = 5000

export interface DuplicateParams {
  /** 0-based and in order; every page when omitted */
  pages?: number[]
  /** how many of each chosen page there are in the end, the original included */
  copies: number
  /** 'each' gives 1 1 2 2, 'set' gives 1 2 1 2 */
  order: 'each' | 'set'
}

/** The new page order, as 0-based pages of the original. */
export function duplicateOrder(pageCount: number, params: DuplicateParams): number[] {
  const all = Array.from({ length: pageCount }, (_, i) => i)
  const chosen = params.pages ?? all
  const picked = new Set(chosen)
  const extra = params.copies - 1
  if (params.order === 'each') {
    return all.flatMap((i) => (picked.has(i) ? Array<number>(params.copies).fill(i) : [i]))
  }
  const after = Math.max(...chosen)
  return all.flatMap((i) =>
    i === after ? [i, ...Array.from({ length: extra }, () => chosen).flat()] : [i],
  )
}

/** The part of a form field that belongs to the field, not to one box on a page. */
const FIELD_PART = 'FT T TU TM Ff V DV MaxLen Opt TI I RV DS Parent'.split(' ')

export async function duplicatePages(file: File, params: DuplicateParams): Promise<OutputFile> {
  if (!Number.isInteger(params.copies) || params.copies < 2) {
    throw new Error('Choose 2 copies or more')
  }
  const { doc, lib, pages } = await loadPages(file)
  if (params.pages && !params.pages.length) throw new Error('Choose at least one page')
  const { PDFArray, PDFDict, PDFName, PDFRef } = lib
  const { context } = doc
  const total = pages.length + (params.pages?.length ?? pages.length) * (params.copies - 1)
  if (total > MAX_DUPLICATED) {
    throw new Error(
      `That would make ${total.toLocaleString('en-GB')} pages; the most is ${MAX_DUPLICATED.toLocaleString('en-GB')}`,
    )
  }
  const annotations = pages.map(() => [] as { dict: PDFDict; ref?: PDFRef; subtype: string }[])
  for (const a of await readAnnotations(doc)) annotations[a.page]?.push(a)

  const fieldKind = (widget: PDFDict) => {
    let at: PDFObject | undefined = widget
    for (let depth = 0; at instanceof PDFDict && depth < 32; depth++) {
      const kind = at.lookup(PDFName.of('FT'))
      if (kind) return kind
      at = at.lookup(PDFName.of('Parent'))
    }
    return undefined
  }

  /**
   * One field may have a box on several pages, but a box may be on one page
   * only. A field stored together with its single box is split in two here, so
   * the copy can add a box of its own.
   */
  const splitField = (page: PDFPageLeaf, entry: { dict: PDFDict; ref?: PDFRef }) => {
    if (!entry.ref || !entry.dict.has(PDFName.of('T'))) return
    const field = context.obj({})
    const widget = entry.dict.clone()
    for (const name of FIELD_PART) {
      const key = PDFName.of(name)
      const value = widget.get(key)
      if (value) field.set(key, value)
      widget.delete(key)
    }
    const old = entry.ref
    const ref = context.register(widget)
    widget.set(PDFName.of('Parent'), old)
    field.set(PDFName.of('Kids'), context.obj([ref]))
    context.assign(old, field)
    const list = page.Annots()
    if (list) {
      page.set(
        PDFName.of('Annots'),
        context.obj(list.asArray().map((item) => (item === old ? ref : item))),
      )
    }
    entry.dict = widget
    entry.ref = ref
  }

  const copyPage = (index: number): PDFRef => {
    const { leaf } = pages[index]
    // content, fonts and pictures are pointed at, not copied
    const page = leaf.clone()
    writeInherited(lib, leaf, page)
    for (const key of ['B', 'StructParents']) page.delete(PDFName.of(key))
    const pageRef = context.register(page)
    const boxes = annotations[index]
    if (!boxes.length) return pageRef

    const fresh = new Map<PDFRef, PDFRef>()
    const copies = boxes.map((box) => {
      const signature = box.subtype === 'Widget' && fieldKind(box.dict) === PDFName.of('Sig')
      if (box.subtype === 'Widget' && !signature) splitField(leaf, box)
      const dict = box.dict.clone()
      const ref = context.register(dict)
      if (box.ref) fresh.set(box.ref, ref)
      dict.set(PDFName.of('P'), pageRef)
      for (const key of ['NM', 'StructParent']) dict.delete(PDFName.of(key))
      const parent = dict.lookup(PDFName.of('Parent'))
      if (signature) {
        // a signature signs one place; its copy is only a picture of it
        for (const key of FIELD_PART) dict.delete(PDFName.of(key))
        dict.set(PDFName.of('Subtype'), PDFName.of('Stamp'))
      } else if (box.subtype === 'Widget' && parent instanceof PDFDict) {
        const kids = parent.lookup(PDFName.of('Kids'))
        if (kids instanceof PDFArray) kids.push(ref)
      }
      return { dict, ref }
    })
    for (const { dict } of copies) {
      for (const key of ['Popup', 'Parent', 'IRT']) {
        const to = dict.get(PDFName.of(key))
        const mine = to instanceof PDFRef ? fresh.get(to) : undefined
        if (mine) dict.set(PDFName.of(key), mine)
      }
    }
    page.set(PDFName.of('Annots'), context.obj(copies.map((c) => c.ref)))
    return pageRef
  }

  const used = new Set<number>()
  const refs = duplicateOrder(pages.length, params).map((index) => {
    if (used.has(index)) return copyPage(index)
    used.add(index)
    return pages[index].ref
  })
  for (const { leaf } of pages) writeInherited(lib, leaf, leaf)
  setPages(lib, doc, refs)
  // printed page names were counted for the old order
  doc.catalog.delete(PDFName.of('PageLabels'))
  dropUnreachable(lib, doc)

  return {
    file: await savePdf(doc, `${baseName(file.name)}-duplicated.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${pages.length} → ${refs.length} pp`,
  }
}

/* ---------- one long page ---------- */

export interface SinglePageParams {
  gapMm: number
  /** 'fit' widens narrower pages to match; the others keep sizes and line them up */
  widths: 'fit' | 'left' | 'center' | 'right'
}

export interface LongPage extends Size {
  /** `x` from the left, `y` from the top, in points */
  items: { page: number; x: number; y: number; width: number; height: number; scale: number }[]
}

export interface SinglePagePlan {
  sheets: LongPage[]
  /** below 1 when everything was made smaller to stay within the limit */
  scale: number
}

/**
 * Below this, text shrunk to fit would be too small to read without zooming a
 * long way in, and several full-size pages serve better than one tiny one.
 */
const LEAST_SCALE = 0.5

export function planSinglePage(sizes: Size[], params: SinglePageParams): SinglePagePlan {
  const widest = Math.max(...sizes.map((s) => s.width))
  const base = sizes.map((s) => (params.widths === 'fit' ? widest / s.width : 1))
  const gap = mmToPt(params.gapMm)
  const total = sizes.reduce((n, s, i) => n + s.height * base[i], gap * (sizes.length - 1))
  const narrow = Math.min(1, MAX_SIDE / widest)
  const whole = Math.min(narrow, MAX_SIDE / total)
  const scale = whole >= LEAST_SCALE ? whole : narrow

  const sheets: LongPage[] = []
  const width = widest * scale
  sizes.forEach((size, page) => {
    // one page too tall by itself still has to go somewhere
    const own = Math.min(base[page] * scale, MAX_SIDE / size.height)
    const w = size.width * own
    const h = size.height * own
    let sheet = sheets[sheets.length - 1]
    const top = sheet ? sheet.height + gap * scale : 0
    // the hair's breadth allows for rounding in the scale worked out above
    if (!sheet || top + h > MAX_SIDE + 0.01) {
      sheet = { width, height: 0, items: [] }
      sheets.push(sheet)
    }
    const y = sheet.items.length ? top : 0
    const spare = width - w
    const x = params.widths === 'left' ? 0 : params.widths === 'right' ? spare : spare / 2
    sheet.items.push({ page, x, y, width: w, height: h, scale: own })
    sheet.height = Math.min(MAX_SIDE, y + h)
  })
  return { sheets, scale }
}

/** From a page's own coordinates to the upright page as seen, origin bottom left. */
function uprightMatrix({ x, y, width, height, turns, unit }: PageFrame): Matrix {
  const turned: Matrix[] = [
    [1, 0, 0, 1, -x, -y],
    [0, -1, 1, 0, -y, x + width],
    [-1, 0, 0, -1, x + width, y + height],
    [0, 1, -1, 0, y + height, -x],
  ]
  return multiply(turned[turns], [unit, 0, 0, unit, 0, 0])
}

/** The page's content as one reusable drawing, its text and vectors untouched. */
function pageDrawing(lib: Lib, leaf: PDFPageLeaf, frame: PageFrame, index: number) {
  const { PDFName, PDFRawStream } = lib
  const { context } = leaf
  const streams = contentStreams(lib, leaf)
  if (!streams.length) return undefined
  const { x, y, width, height } = frame
  const shape = {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [x, y, x + width, y + height],
  }
  let drawing: PDFRawStream
  if (streams.length === 1) {
    drawing = PDFRawStream.of(streams[0].dict.clone(), streams[0].contents)
    for (const [key, value] of context.obj(shape).entries()) drawing.dict.set(key, value)
  } else {
    let bytes: Uint8Array
    try {
      bytes = decodeContents(lib, leaf)
    } catch {
      throw new Error(`Page ${index + 1} is stored in a way that cannot be read here`)
    }
    drawing = context.flateStream(bytes, shape)
  }
  const resources = leaf.getInheritableAttribute(PDFName.of('Resources'))
  drawing.dict.set(PDFName.of('Resources'), resources ?? context.obj({}))
  return context.register(drawing)
}

/**
 * How an annotation looks right now, and the matrix that puts it on its page.
 * `undefined` means it shows nothing; 'missing' that it should but cannot.
 */
function appearanceOf(
  lib: Lib,
  dict: PDFDict,
): { ref: PDFRef; place: Matrix } | 'missing' | undefined {
  const { PDFDict, PDFName, PDFNumber, PDFRef, PDFStream } = lib
  const { context } = dict
  const flags = dict.lookup(PDFName.of('F'))
  const HIDDEN = 2 | 32
  if (flags instanceof PDFNumber && flags.asNumber() & HIDDEN) return undefined

  const looks = dict.lookup(PDFName.of('AP'))
  let raw = looks instanceof PDFDict ? looks.get(PDFName.of('N')) : undefined
  if (!raw) return 'missing'
  let look = context.lookup(raw)
  if (look instanceof PDFDict) {
    const state = dict.lookup(PDFName.of('AS'))
    raw = state instanceof lib.PDFName ? look.get(state) : undefined
    look = context.lookup(raw)
  }
  const rect = numbersIn(lib, dict.lookup(PDFName.of('Rect')))
  if (!(look instanceof PDFStream) || !(raw instanceof PDFRef) || rect?.length !== 4) {
    return undefined
  }
  const box = numbersIn(lib, look.dict.lookup(PDFName.of('BBox')))
  if (box?.length !== 4) return undefined
  const own = numbersIn(lib, look.dict.lookup(PDFName.of('Matrix')))
  const matrix = (own?.length === 6 ? own : [1, 0, 0, 1, 0, 0]) as Matrix

  const corners = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[0], box[3]],
    [box[2], box[3]],
  ].map(([x, y]) => applyPoint(matrix, x, y))
  const x0 = Math.min(...corners.map((c) => c[0]))
  const y0 = Math.min(...corners.map((c) => c[1]))
  const w = Math.max(...corners.map((c) => c[0])) - x0
  const h = Math.max(...corners.map((c) => c[1])) - y0
  if (!w || !h) return undefined
  const left = Math.min(rect[0], rect[2])
  const bottom = Math.min(rect[1], rect[3])
  const sx = Math.abs(rect[2] - rect[0]) / w
  const sy = Math.abs(rect[3] - rect[1]) / h
  look.dict.set(PDFName.of('Subtype'), PDFName.of('Form'))
  return { ref: raw, place: [sx, 0, 0, sy, left - x0 * sx, bottom - y0 * sy] }
}

export async function joinIntoOnePage(file: File, params: SinglePageParams): Promise<OutputFile> {
  const { doc, lib, pages } = await loadPages(file)
  const { PDFDict, PDFName, PDFNumber, PDFPageLeaf } = lib
  const { context } = doc
  const frames = pages.map(({ leaf }) => pageFrame(lib, leaf))
  const { sheets, scale } = planSinglePage(frames.map(frameSize), params)
  const annotations = pages.map(() => [] as { dict: PDFDict; ref?: PDFRef; subtype: string }[])
  for (const a of await readAnnotations(doc)) annotations[a.page]?.push(a)

  const root = doc.catalog.get(PDFName.of('Pages')) as PDFRef
  /** where each old page ended up; `top` is its upper edge on the long page */
  const moved = new Map<PDFRef, { to: PDFRef; m: Matrix; top: number; index: number }>()
  let drawn = 0
  let lost = 0

  const refs = sheets.map((sheet) => {
    const page = PDFPageLeaf.withContextAndParent(context, root)
    const pageRef = context.register(page)
    page.set(PDFName.of('MediaBox'), context.obj([0, 0, sheet.width, sheet.height]))
    const drawings = context.obj({})
    const links = context.obj([])
    const ops: string[] = []
    const draw = (name: string, ref: PDFRef, m: Matrix) => {
      drawings.set(PDFName.of(name), ref)
      ops.push(`q ${m.map(num).join(' ')} cm /${name} Do Q`)
    }

    for (const item of sheet.items) {
      const { leaf, ref } = pages[item.page]
      const m = multiply(uprightMatrix(frames[item.page]), [
        item.scale,
        0,
        0,
        item.scale,
        item.x,
        sheet.height - item.y - item.height,
      ])
      moved.set(ref, { to: pageRef, m, top: sheet.height - item.y, index: item.page })
      const content = pageDrawing(lib, leaf, frames[item.page], item.page)
      if (content) draw(`P${item.page + 1}`, content, m)
      // mixing colours needs to know the colour space the pages were made for
      const group = leaf.get(PDFName.of('Group'))
      if (group && !page.has(PDFName.of('Group'))) page.set(PDFName.of('Group'), group)

      annotations[item.page].forEach(({ dict, ref: own, subtype }, i) => {
        if (subtype === 'Popup') return
        if (subtype === 'Link') {
          const link = dict.clone()
          moveAnnotation(lib, link, m)
          link.set(PDFName.of('P'), pageRef)
          link.delete(PDFName.of('StructParent'))
          links.push(own ? (context.assign(own, link), own) : link)
          return
        }
        const look = appearanceOf(lib, dict)
        if (look === 'missing') {
          // an empty button has nothing to show and nothing to lose
          if (subtype !== 'Widget' || dict.has(PDFName.of('V'))) lost++
        } else if (look) {
          drawn++
          draw(`A${item.page + 1}x${i}`, look.ref, multiply(look.place, m))
        }
      })
    }
    page.set(PDFName.of('Resources'), context.obj({ XObject: drawings }))
    page.set(PDFName.of('Contents'), context.register(context.flateStream(ops.join('\n'))))
    if (links.size()) page.set(PDFName.of('Annots'), links)
    return pageRef
  })

  // links and bookmarks now lead to the old page's place on the long one
  eachDestination(lib, doc, (target, page, kind) => {
    const spot = moved.get(page)
    if (!spot) return
    const { x, y, width, height, turns } = frames[spot.index]
    const at = kind === 'XYZ' || kind === 'FitR' ? 3 : kind.endsWith('H') ? 2 : -1
    const value = at > 0 && at < target.size() ? target.lookup(at) : undefined
    let top = spot.top
    if (value instanceof PDFNumber && turns === 0) {
      const inside = Math.min(Math.max(value.asNumber(), y), y + height)
      top = applyPoint(spot.m, x + width / 2, inside)[1]
    }
    while (target.size()) target.remove(target.size() - 1)
    for (const part of context.obj([spot.to, 'XYZ', null, top, null]).asArray()) {
      target.push(part)
    }
  })

  setPages(lib, doc, refs)
  // these all describe the pages that are gone
  for (const key of ['AcroForm', 'StructTreeRoot', 'MarkInfo', 'PageLabels', 'Threads']) {
    doc.catalog.delete(PDFName.of(key))
  }
  const opening = doc.catalog.lookup(PDFName.of('OpenAction'))
  if (opening instanceof PDFDict && opening.has(PDFName.of('JS'))) {
    doc.catalog.delete(PDFName.of('OpenAction'))
  }
  dropUnreachable(lib, doc)

  const warnings: string[] = []
  if (sheets.length > 1) {
    warnings.push(
      `One page would be longer than a PDF allows (5,080 mm), so this is ${sheets.length} long pages.`,
    )
  } else if (scale < 0.9995) {
    warnings.push(
      `Scaled to ${Math.floor(scale * 100)}% to stay within the longest page a PDF allows (5,080 mm).`,
    )
  }
  if (drawn) {
    warnings.push('Form fields and comments are now part of the page and cannot be edited.')
  }
  if (lost) {
    warnings.push(
      `${lost} form field${lost === 1 ? '' : 's'} or comment${lost === 1 ? '' : 's'} had no stored appearance and could not be drawn.`,
    )
  }
  return {
    file: await savePdf(doc, `${baseName(file.name)}-single-page.pdf`),
    sourceName: file.name,
    sourceSize: file.size,
    note: `${pages.length} pp → ${sheets.length === 1 ? 'one page' : `${sheets.length} long pages`}`,
    warning: warnings.join(' ') || undefined,
  }
}
