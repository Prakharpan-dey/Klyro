import type { PDFDict, PDFDocument, PDFObject, PDFRef } from 'pdf-lib'
import { formatBytes } from '@/lib/format'
import { formatPageList } from '@/lib/pageRange'
import { loadPdf, pdfLib } from '../core/load'
import { flattenOutline, readOutline } from '../core/outline'
import { readAnnotations, readNameTree, readStreams } from '../core/walk'

/**
 * What a PDF is made of. Read from the file's own objects, never by drawing it.
 *
 * "Pages" for a font or an image means the pages whose resources list it. That
 * includes what sits inside form XObjects, patterns and annotation appearances.
 */

export class InspectError extends Error {}

export interface PageGroup {
  /** 0-based */
  pages: number[]
  /** as shown on screen: cropped, turned and scaled, in millimetres */
  widthMm: number
  heightMm: number
  rotation: number
  /** boxes that say something: the media box, and any other that differs from its default */
  boxes: { name: string; box: Box }[]
}

/** left, bottom, right, top in PDF points */
export type Box = [number, number, number, number]

export interface FontInfo {
  name: string
  type: string
  embedded: boolean
  subset: boolean
  /** one of the 14 fonts every reader supplies itself */
  standard: boolean
  /** separate copies of the same font in the file */
  copies: number
  /** stored size of the embedded font files */
  bytes: number
  /** 0-based */
  pages: number[]
}

export interface ImageInfo {
  width: number
  height: number
  format: string
  /** stored size, with the transparency mask if it has one */
  bytes: number
  transparent: boolean
  /** 0-based */
  pages: number[]
}

export type SpaceCategory = 'images' | 'fonts' | 'content' | 'attachments' | 'other'

export interface SpaceShare {
  category: SpaceCategory
  bytes: number
}

export interface PdfInspection {
  name: string
  size: number
  version: string
  pageCount: number
  pageGroups: PageGroup[]
  fonts: FontInfo[]
  images: ImageInfo[]
  /** pictures stored in the file that no page lists */
  strayImages: number
  bookmarks: number
  links: number
  attachments: number
  formFields: number
  tagged: boolean
  signatures: number
  webOptimised: boolean
  /** always adds up to `size` */
  space: SpaceShare[]
}

export const SPACE_LABELS: Record<SpaceCategory, string> = {
  images: 'Images',
  fonts: 'Fonts',
  content: 'Page content',
  attachments: 'Attachments',
  other: 'Structure and other',
}

type PdfLib = typeof import('pdf-lib')

const STANDARD_FONTS =
  /^(Courier|Helvetica|Times|Symbol|ZapfDingbats)(-(Roman|Bold|Italic|Oblique|BoldItalic|BoldOblique))?$/

function readers(lib: PdfLib, doc: PDFDocument) {
  const { PDFArray, PDFDict, PDFName, PDFNumber, PDFStream } = lib
  /** The entry's own dictionary, or a stream's; undefined for anything else. */
  const dictOf = (value: PDFObject | undefined): PDFDict | undefined => {
    const found = doc.context.lookup(value)
    return found instanceof PDFDict ? found : found instanceof PDFStream ? found.dict : undefined
  }
  const get = (dict: PDFDict | undefined, key: string) => dict?.get(PDFName.of(key))
  const look = (dict: PDFDict | undefined, key: string) => dict?.lookup(PDFName.of(key))
  const nameAt = (dict: PDFDict | undefined, key: string) => {
    const value = look(dict, key)
    return value instanceof PDFName ? value.decodeText() : undefined
  }
  const numberAt = (dict: PDFDict | undefined, key: string) => {
    const value = look(dict, key)
    return value instanceof PDFNumber ? value.asNumber() : undefined
  }
  const listAt = (dict: PDFDict | undefined, key: string): PDFObject[] => {
    const value = look(dict, key)
    return value instanceof PDFArray ? value.asArray() : []
  }
  /** A page entry that may be written on any of the page's parents instead. */
  const inherited = (page: PDFDict, key: string): PDFObject | undefined => {
    const seen = new Set<PDFDict>()
    let node: PDFDict | undefined = page
    while (node && !seen.has(node)) {
      seen.add(node)
      const value = look(node, key)
      if (value) return value
      node = dictOf(get(node, 'Parent'))
    }
    return undefined
  }
  return { dictOf, get, look, nameAt, numberAt, listAt, inherited }
}

type Readers = ReturnType<typeof readers>

/** The version in the header, unless the catalogue names a later one. */
function readVersion(head: string, r: Readers, doc: PDFDocument): string {
  const header = /%PDF-(\d+\.\d+)/.exec(head)?.[1]
  const later = r.nameAt(doc.catalog, 'Version')
  if (later && /^\d+\.\d+$/.test(later) && (!header || Number(later) > Number(header))) return later
  return header ?? 'not stated'
}

/** Laid out for the web, and not changed since: a later edit makes the length wrong. */
function isLinearised(head: string, size: number): boolean {
  const start = /<<[^>]*\/Linearized\b[^>]*>>/.exec(head)?.[0]
  return Number(/\/L\s+(\d+)/.exec(start ?? '')?.[1]) === size
}

function readPageGroups(lib: PdfLib, doc: PDFDocument, r: Readers): PageGroup[] {
  const { PDFArray, PDFNumber } = lib
  const groups = new Map<string, PageGroup>()

  const boxAt = (page: PDFDict, key: string, passedDown: boolean): Box | undefined => {
    const value = passedDown ? r.inherited(page, key) : r.look(page, key)
    if (!(value instanceof PDFArray) || value.size() !== 4) return undefined
    const n = value.asArray().map((_, i) => value.lookup(i))
    if (!n.every((v) => v instanceof PDFNumber)) return undefined
    const [a, b, c, d] = n.map(
      (v) => Math.round((v as { asNumber(): number }).asNumber() * 100) / 100,
    )
    // the corners may be given in either order
    return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]
  }
  const same = (a: Box, b: Box) => a.every((v, i) => Math.abs(v - b[i]) < 0.05)

  doc.getPages().forEach(({ node }, index) => {
    const media = boxAt(node, 'MediaBox', true) ?? [0, 0, 612, 792]
    const asked = boxAt(node, 'CropBox', true) ?? media
    // readers show only the part of the crop box that lies on the sheet
    const cut: Box = [
      Math.max(asked[0], media[0]),
      Math.max(asked[1], media[1]),
      Math.min(asked[2], media[2]),
      Math.min(asked[3], media[3]),
    ]
    const crop = cut[2] > cut[0] && cut[3] > cut[1] ? cut : media

    const boxes = [{ name: 'Media', box: media }]
    if (!same(crop, media)) boxes.push({ name: 'Crop', box: crop })
    for (const name of ['Bleed', 'Trim', 'Art']) {
      const box = boxAt(node, `${name}Box`, false)
      if (box && !same(box, crop)) boxes.push({ name, box })
    }

    const turn = r.inherited(node, 'Rotate')
    const rotation = turn instanceof PDFNumber ? ((turn.asNumber() % 360) + 360) % 360 : 0
    const unit = r.numberAt(node, 'UserUnit') ?? 1
    const mm = (points: number) => Math.round((points * unit * 254) / 72) / 10
    const width = mm(crop[2] - crop[0])
    const height = mm(crop[3] - crop[1])
    const sideways = rotation % 180 === 90

    const key = JSON.stringify([boxes, rotation, unit])
    const group = groups.get(key)
    if (group) group.pages.push(index)
    else {
      groups.set(key, {
        pages: [index],
        widthMm: sideways ? height : width,
        heightMm: sideways ? width : height,
        rotation,
        boxes,
      })
    }
  })
  return [...groups.values()]
}

interface Usage {
  /** font dictionary to the pages listing it */
  fonts: Map<PDFDict, Set<number>>
  images: Map<PDFDict, Set<number>>
}

/** Follows every page's resources down through whatever they contain. */
function readUsage(lib: PdfLib, doc: PDFDocument, r: Readers): Usage {
  const { PDFDict } = lib
  const usage: Usage = { fonts: new Map(), images: new Map() }

  const pages = doc.getPages()
  const visit = (page: number | null, start: (PDFDict | undefined)[]) => {
    const seen = new Set<PDFDict>()
    // a queue rather than recursion: a file may nest forms as deep as it likes
    const queue = [...start]
    const entries = (dict: PDFDict | undefined) =>
      dict ? dict.values().map((value) => r.dictOf(value)) : []
    const note = (map: Map<PDFDict, Set<number>>, dict: PDFDict) => {
      const on = map.get(dict) ?? new Set<number>()
      if (page !== null) on.add(page)
      map.set(dict, on)
    }

    for (let next = 0; next < queue.length; next++) {
      const resources = queue[next]
      if (!resources || seen.has(resources)) continue
      seen.add(resources)

      const fonts = entries(r.dictOf(r.get(resources, 'Font')))
      const forms = [
        ...entries(r.dictOf(r.get(resources, 'XObject'))),
        // a tiling pattern is drawn by a small page of its own
        ...entries(r.dictOf(r.get(resources, 'Pattern'))),
      ]
      for (const state of entries(r.dictOf(r.get(resources, 'ExtGState')))) {
        // a graphics state can choose a font, and hold a form as a soft mask
        fonts.push(r.dictOf(r.listAt(state, 'Font')[0]))
        forms.push(r.dictOf(r.get(r.dictOf(r.get(state, 'SMask')), 'G')))
      }
      for (const font of fonts) {
        if (!font) continue
        note(usage.fonts, font)
        // the letters of a Type 3 font are drawings with resources of their own
        queue.push(r.dictOf(r.get(font, 'Resources')))
      }
      for (const form of forms) {
        if (!form) continue
        if (r.nameAt(form, 'Subtype') === 'Image') note(usage.images, form)
        else queue.push(r.dictOf(r.get(form, 'Resources')))
      }
    }
  }

  pages.forEach(({ node }, index) => {
    const start = [r.dictOf(r.inherited(node, 'Resources'))]
    for (const item of r.listAt(node, 'Annots')) {
      const looks = r.dictOf(r.get(r.dictOf(item), 'AP'))
      for (const key of ['N', 'R', 'D']) {
        const look = r.look(looks, key)
        // either the drawing itself or one drawing per state (on, off)
        const drawings = look instanceof PDFDict ? look.values() : look ? [look] : []
        for (const drawing of drawings) start.push(r.dictOf(r.get(r.dictOf(drawing), 'Resources')))
      }
    }
    visit(index, start)
  })
  // fonts kept ready for typing into the form belong to no page
  visit(null, [r.dictOf(r.get(r.dictOf(r.get(doc.catalog, 'AcroForm')), 'DR'))])
  return usage
}

const FONT_FILES = ['FontFile', 'FontFile2', 'FontFile3']

function describeFonts(
  usage: Usage,
  r: Readers,
  sizeOf: (ref: PDFObject | undefined) => number,
): FontInfo[] {
  const rows = new Map<string, FontInfo & { on: Set<number>; files: Set<PDFObject> }>()
  for (const [font, pages] of usage.fonts) {
    const subtype = r.nameAt(font, 'Subtype')
    // a composite font keeps its details one level down
    const inner = subtype === 'Type0' ? r.dictOf(r.listAt(font, 'DescendantFonts')[0]) : font
    const descriptor = r.dictOf(r.get(inner, 'FontDescriptor'))
    const files = FONT_FILES.map((key) => r.get(descriptor, key)).filter((f) => r.dictOf(f))
    const raw =
      r.nameAt(font, 'BaseFont') ??
      r.nameAt(inner, 'BaseFont') ??
      r.nameAt(descriptor, 'FontName') ??
      r.nameAt(font, 'Name') ??
      'Unnamed'
    const name = raw.replace(/^[A-Z]{6}\+/, '')
    const drawn = subtype === 'Type3'
    const innerType = r.nameAt(inner, 'Subtype')
    const type = drawn
      ? 'Type 3'
      : innerType === 'TrueType'
        ? 'TrueType'
        : innerType === 'CIDFontType2'
          ? 'TrueType (CID)'
          : innerType === 'CIDFontType0'
            ? 'Type 1 (CID)'
            : innerType === 'MMType1'
              ? 'Multiple Master'
              : innerType === 'Type1'
                ? 'Type 1'
                : 'Unknown type'
    const embedded = drawn || files.length > 0
    const subset = raw !== name
    const key = [name, type, embedded, subset].join('|')
    const row = rows.get(key) ?? {
      name,
      type,
      embedded,
      subset,
      standard: !embedded && STANDARD_FONTS.test(name),
      copies: 0,
      bytes: 0,
      pages: [],
      on: new Set<number>(),
      files: new Set<PDFObject>(),
    }
    row.copies++
    for (const page of pages) row.on.add(page)
    for (const file of files) if (file) row.files.add(file)
    rows.set(key, row)
  }
  return [...rows.values()]
    .map(({ on, files, ...row }) => ({
      ...row,
      bytes: [...files].reduce((n, file) => n + sizeOf(file), 0),
      pages: [...on].sort((a, b) => a - b),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

const IMAGE_FORMATS: Record<string, string> = {
  DCTDecode: 'JPEG',
  JPXDecode: 'JPEG 2000',
  JBIG2Decode: 'JBIG2',
  CCITTFaxDecode: 'Fax (CCITT)',
  FlateDecode: 'Lossless (Flate)',
  LZWDecode: 'Lossless (LZW)',
  RunLengthDecode: 'Lossless (RLE)',
}

function imageFormat(lib: PdfLib, dict: PDFDict, r: Readers): string {
  const filter = r.look(dict, 'Filter')
  const last =
    filter instanceof lib.PDFArray && filter.size() ? filter.lookup(filter.size() - 1) : filter
  // the last filter is the picture's own; any before it only wrap the bytes
  const name = last instanceof lib.PDFName ? last.decodeText() : undefined
  return name ? (IMAGE_FORMATS[name] ?? 'Uncompressed') : 'Uncompressed'
}

function describeImages(
  lib: PdfLib,
  usage: Usage,
  r: Readers,
  sizeOf: (ref: PDFObject | undefined) => number,
  sizes: Map<PDFDict, number>,
): ImageInfo[] {
  return [...usage.images]
    .map(([dict, pages]) => {
      const masks = ['SMask', 'Mask'].map((key) => r.get(dict, key)).filter((m) => r.dictOf(m))
      return {
        width: r.numberAt(dict, 'Width') ?? 0,
        height: r.numberAt(dict, 'Height') ?? 0,
        format: imageFormat(lib, dict, r),
        bytes: (sizes.get(dict) ?? 0) + masks.reduce((n, mask) => n + sizeOf(mask), 0),
        transparent: masks.length > 0,
        pages: [...pages].sort((a, b) => a - b),
      }
    })
    .sort((a, b) => b.bytes - a.bytes)
}

/**
 * Decides what each stream is for. Font programs, letter maps and page drawings
 * carry no label of their own, so what counts is which entry points at them.
 */
function classifyStreams(lib: PdfLib, doc: PDFDocument, r: Readers) {
  const { PDFArray, PDFDict, PDFRef, PDFStream } = lib
  const category = new Map<PDFRef, SpaceCategory>()
  const claim = (value: PDFObject | undefined, as: SpaceCategory) => {
    if (value instanceof PDFRef && !category.has(value)) category.set(value, as)
  }

  const inspect = (dict: PDFDict) => {
    const type = r.nameAt(dict, 'Type')
    for (const file of r.dictOf(r.get(dict, 'EF'))?.values() ?? []) claim(file, 'attachments')
    for (const key of [...FONT_FILES, 'ToUnicode', 'CIDToGIDMap', 'CIDSet']) {
      claim(r.get(dict, key), 'fonts')
    }
    if (type === 'Font') {
      claim(r.get(dict, 'Encoding'), 'fonts')
      for (const letter of r.dictOf(r.get(dict, 'CharProcs'))?.values() ?? []) {
        claim(letter, 'fonts')
      }
    }
    claim(r.get(dict, 'Thumb'), 'images')
    claim(r.get(dict, 'JBIG2Globals'), 'images')
    if (type === 'Page') {
      claim(r.get(dict, 'Contents'), 'content')
      for (const part of r.listAt(dict, 'Contents')) claim(part, 'content')
    }
  }

  // only what is written inside each object is opened, never a reference, so
  // this ends however the objects point at each other
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const queue: PDFObject[] = [object]
    while (queue.length) {
      const value = queue.pop()
      if (value instanceof PDFArray) queue.push(...value.asArray())
      const dict =
        value instanceof PDFDict ? value : value instanceof PDFStream ? value.dict : undefined
      if (!dict) continue
      inspect(dict)
      queue.push(...dict.values())
    }
  }
  return category
}

export async function inspectPdfContents(file: File): Promise<PdfInspection> {
  const lib = await pdfLib()
  const doc = await loadPdf(file).catch((err: Error) => {
    throw new InspectError(err.message)
  })
  try {
    return await inspectDocument(lib, doc, file)
  } catch {
    // pdf-lib trusts the page tree more than a damaged file deserves
    throw new InspectError(
      `${file.name} is damaged and could not be read in full. Try Repair first`,
    )
  }
}

async function inspectDocument(lib: PdfLib, doc: PDFDocument, file: File): Promise<PdfInspection> {
  const { PDFBool, PDFDict, PDFRef, PDFSignature } = lib
  const r = readers(lib, doc)
  const head = new TextDecoder('latin1').decode(await file.slice(0, 2048).arrayBuffer())

  const streams = await readStreams(doc)
  const byRef = new Map(streams.map((s) => [s.ref, s.bytes]))
  const byDict = new Map(streams.map((s) => [s.dict, s.bytes]))
  const sizeOf = (ref: PDFObject | undefined) => (ref instanceof PDFRef ? (byRef.get(ref) ?? 0) : 0)

  const claimed = classifyStreams(lib, doc, r)
  const totals: Record<SpaceCategory, number> = {
    images: 0,
    fonts: 0,
    content: 0,
    attachments: 0,
    other: 0,
  }
  for (const stream of streams) {
    const category =
      claimed.get(stream.ref) ??
      (stream.type === 'EmbeddedFile'
        ? 'attachments'
        : stream.subtype === 'Image'
          ? 'images'
          : stream.subtype === 'Form' || r.numberAt(stream.dict, 'PatternType') === 1
            ? 'content'
            : 'other')
    totals[category] += stream.bytes
  }
  // everything that is not a stream (the objects, the index of where they are,
  // versions replaced by a later edit) is whatever remains of the file
  const named = totals.images + totals.fonts + totals.content + totals.attachments
  totals.other = Math.max(0, file.size - named)

  const usage = readUsage(lib, doc, r)
  const masks = new Set<PDFDict | undefined>()
  for (const { dict } of streams) {
    for (const key of ['SMask', 'Mask']) masks.add(r.dictOf(r.get(dict, key)))
  }
  const strayImages = streams.filter(
    (s) => s.subtype === 'Image' && !usage.images.has(s.dict) && !masks.has(s.dict),
  ).length

  const annotations = await readAnnotations(doc)
  // a file pinned to a page may also be on the document's own list
  const attached = new Set<PDFObject | undefined>(
    (await readNameTree(doc, 'EmbeddedFiles')).map((entry) => entry.value),
  )
  for (const { dict, subtype } of annotations) {
    if (subtype === 'FileAttachment') attached.add(r.look(dict, 'FS'))
  }

  const mark = r.look(r.dictOf(r.get(doc.catalog, 'MarkInfo')), 'Marked')
  const bookmarks = flattenOutline(await readOutline(doc)).length
  const fonts = describeFonts(usage, r, sizeOf)
  const images = describeImages(lib, usage, r, sizeOf, byDict)
  const pageGroups = readPageGroups(lib, doc, r)

  // last, because pdf-lib tidies the form as it opens it
  const hasForm = r.look(doc.catalog, 'AcroForm') instanceof PDFDict
  const fields = hasForm ? doc.getForm().getFields() : []
  const signatures = fields.filter(
    (field) =>
      field instanceof PDFSignature &&
      // an empty signature box has no value yet
      r.look(r.dictOf(r.inherited(field.acroField.dict, 'V')), 'Contents'),
  ).length

  return {
    name: file.name,
    size: file.size,
    version: readVersion(head, r, doc),
    pageCount: doc.getPageCount(),
    pageGroups,
    fonts,
    images,
    strayImages,
    bookmarks,
    links: annotations.filter((a) => a.subtype === 'Link').length,
    attachments: attached.size,
    formFields: fields.length,
    tagged: mark === PDFBool.True && r.look(doc.catalog, 'StructTreeRoot') instanceof PDFDict,
    signatures,
    webOptimised: isLinearised(head, file.size),
    space: (Object.keys(totals) as SpaceCategory[]).map((category) => ({
      category,
      bytes: totals[category],
    })),
  }
}

/* ---- wording shared by the page and the text report ---- */

export function describeSize(group: PageGroup): string {
  return `${group.widthMm} × ${group.heightMm} mm`
}

export function describeBox(box: Box): string {
  const [left, bottom, right, top] = box
  const tidy = (n: number) => Math.round(n * 100) / 100
  return `${tidy(right - left)} × ${tidy(top - bottom)} pt${left || bottom ? ` from ${left}, ${bottom}` : ''}`
}

export function describePages(pages: number[]): string {
  if (!pages.length) return 'form only'
  return `${pages.length === 1 ? 'page' : 'pages'} ${formatPageList(pages)}`
}

export function describeFont(font: FontInfo): string {
  return [
    font.type,
    font.embedded
      ? font.subset
        ? 'embedded, only the letters used'
        : 'embedded in full'
      : font.standard
        ? 'not embedded, standard font'
        : 'not embedded',
    font.bytes ? formatBytes(font.bytes) : '',
    font.copies > 1 ? `${font.copies} copies` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function describeImage(image: ImageInfo): string {
  return [
    image.format,
    formatBytes(image.bytes),
    image.transparent ? 'with a transparency mask' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function sharePercent(bytes: number, size: number): string {
  const percent = size ? (bytes / size) * 100 : 0
  return percent > 0 && percent < 0.1 ? '<0.1%' : `${percent.toFixed(1)}%`
}

export function inspectionToText(report: PdfInspection): string {
  const yesNo = (value: boolean) => (value ? 'yes' : 'no')
  const lines = [
    report.name,
    '',
    `PDF version: ${report.version}`,
    `File size: ${formatBytes(report.size)} (${report.size} bytes)`,
    `Pages: ${report.pageCount}`,
    `Bookmarks: ${report.bookmarks}`,
    `Links: ${report.links}`,
    `Attachments: ${report.attachments}`,
    `Form fields: ${report.formFields}`,
    `Tagged for accessibility: ${yesNo(report.tagged)}`,
    `Signatures: ${report.signatures}`,
    `Web-optimised: ${yesNo(report.webOptimised)}`,
    '',
    'WHAT TAKES UP THE SPACE',
    ...report.space.map(
      ({ category, bytes }) =>
        `${SPACE_LABELS[category]}: ${bytes} bytes (${sharePercent(bytes, report.size)})`,
    ),
    '',
    'PAGE SIZES',
    ...report.pageGroups.map(
      (group) =>
        `${describePages(group.pages)}: ${describeSize(group)}${group.rotation ? `, turned ${group.rotation}°` : ''} (${group.boxes
          .map(({ name, box }) => `${name} ${describeBox(box)}`)
          .join('; ')})`,
    ),
    '',
    `FONTS (${report.fonts.length})`,
    ...report.fonts.map(
      (font) => `${font.name}: ${describeFont(font)} · ${describePages(font.pages)}`,
    ),
    '',
    `IMAGES (${report.images.length})`,
    ...report.images.map(
      (image) =>
        `${image.width} × ${image.height} px: ${describeImage(image)} · ${describePages(image.pages)}`,
    ),
  ]
  if (report.strayImages) lines.push(`Stored but not listed on any page: ${report.strayImages}`)
  return `${lines.join('\n')}\n`
}
