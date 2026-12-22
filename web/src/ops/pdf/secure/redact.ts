import type { PDFDocument, PDFObject } from 'pdf-lib'
import { plural } from '@/lib/format'
import { formatPageList } from '@/lib/pageRange'
import type { OutputFile, Progress } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { findOnPage, readTerm, says } from './findText'
import { pagePicker } from '../core/pagePicker'
import { closePdf, openPdf, renderPage } from '../core/pdfjs'

/**
 * Removes content from a PDF rather than covering it up.
 *
 * The obvious implementation — draw a black rectangle over the words — is the
 * wrong one, and it is the one that leaks. A rectangle is just another object
 * painted on top; the text underneath is still in the file, still selectable,
 * still returned by any extractor. Documents have been un-redacted this way in
 * public more than once.
 *
 * So a page carrying a redaction is rendered to an image, the black boxes are
 * painted onto that image, and the image replaces the page. The original
 * content stream is discarded, which means the covered pixels are the only
 * record that ever existed. Pages with nothing to redact are copied across
 * untouched, so the rest of the document keeps its text, its selectability and
 * its size.
 *
 * Positions are fractions of the page as the reader sees it, from the top-left
 * corner. The preview, the search and the rebuilt picture all share that view,
 * so a page that is turned or cropped needs no arithmetic of its own.
 */

/** A box on a page, as fractions of the page from its top-left corner. */
export interface FractionBox {
  /** zero based */
  page: number
  x: number
  y: number
  w: number
  h: number
}

export interface RedactParams {
  /** boxes drawn by hand on the page preview */
  boxes: FractionBox[]
  /** strings to find and cover wherever they appear */
  terms: string[]
  /** resolution the redacted pages are rebuilt at */
  dpi: number
}

export interface RedactResult extends OutputFile {
  /** how many places were covered, so the UI can say what happened */
  covered: number
  /** pages that were rebuilt as images */
  rebuilt: number
}

export class NothingToRedactError extends Error {
  constructor(detail?: string) {
    super(
      detail ??
        'Nothing matched. Check the spelling, or draw a box on the page: words inside a picture or scan cannot be searched',
    )
  }
}

/** What the search could not take care of, so nobody sends the file believing it did. */
function warningFor(missing: Set<string>, doubtful: Map<string, number[]>): string | undefined {
  const parts = [...doubtful].map(
    ([term, pages]) =>
      `${term} may also be on page${pages.length === 1 ? '' : 's'} ${formatPageList(pages)}, broken up in a way the search cannot be sure of. Check there, and draw a box over it if it is.`,
  )
  if (missing.size) {
    parts.push(
      `Not found, so not covered: ${[...missing].join(', ')}. Words inside a picture or scan cannot be searched. Draw a box over them instead.`,
    )
  }
  return parts.length ? parts.join(' ') : undefined
}

/** Pages that say a term somewhere other than in their visible text. */
async function hiddenMentions(doc: PDFDocument, terms: string[]): Promise<number[]> {
  const wanted = terms.map(readTerm).filter((term) => term !== undefined)
  if (!wanted.length) return []
  const { PDFArray, PDFDict, PDFHexString, PDFName, PDFPageLeaf, PDFStream, PDFString } =
    await pdfLib()
  const mentions = (text: string) => wanted.some((term) => says(term, text))
  // fonts and pictures say nothing, and a list of siblings leads to other pages
  const skipped = new Set(['Resources', 'P', 'Kids'].map((key) => PDFName.of(key)))

  return doc.getPageIndices().filter((index) => {
    const page = doc.getPage(index).node
    const seen = new Set<PDFObject>([page])
    const queue: (PDFObject | undefined)[] = []
    for (const [key, value] of page.entries()) {
      if (!['Resources', 'Contents', 'Parent'].includes(key.decodeText())) queue.push(value)
    }
    while (queue.length) {
      const object = doc.context.lookup(queue.pop())
      if (!object || seen.has(object) || object instanceof PDFPageLeaf) continue
      seen.add(object)
      if (object instanceof PDFString || object instanceof PDFHexString) {
        if (mentions(object.decodeText())) return true
      } else if (object instanceof PDFName) {
        if (mentions(object.decodeText())) return true
      } else if (object instanceof PDFArray) queue.push(...object.asArray())
      else {
        const dict = object instanceof PDFStream ? object.dict : object
        if (!(dict instanceof PDFDict)) continue
        for (const [key, value] of dict.entries()) if (!skipped.has(key)) queue.push(value)
      }
    }
    return false
  })
}

export async function redactPdf(
  file: File,
  params: RedactParams,
  onProgress?: Progress,
): Promise<RedactResult> {
  const terms = params.terms.map((t) => t.trim()).filter(Boolean)
  const source = await loadPdf(file)
  const count = source.getPageCount()
  const doc = await openPdf(file)

  try {
    const boxes = params.boxes.filter((box) => box.page < count)
    let covered = boxes.length
    const missing = new Set(terms)
    const doubtful = new Map<string, number[]>()
    for (let i = 0; terms.length && i < count; i++) {
      onProgress?.(i, count * 2, `Searching page ${i + 1} of ${count}`)
      const { matches, unsure } = await findOnPage(doc, i, terms)
      for (const term of unsure) {
        missing.delete(term)
        doubtful.set(term, [...(doubtful.get(term) ?? []), i])
      }
      for (const match of matches) {
        missing.delete(match.term)
        boxes.push(...match.boxes.map((box) => ({ page: i, ...box })))
        covered++
      }
    }
    if (!boxes.length) throw new NothingToRedactError(warningFor(missing, doubtful))
    const touched = new Set(boxes.map((box) => box.page))
    // A page can hold a term where nobody sees it: the name of a form field, a
    // choice not taken. Rebuilding the page as a picture takes those out too.
    const unseen = await hiddenMentions(source, terms)
    for (const i of unseen) touched.add(i)

    // The untouched pages come first, in one go. Copied one at a time, a page
    // linking to a redacted one would bring the original of it along, unseen
    // but readable by anyone who looks inside the file.
    const { pick } = await pagePicker(source)
    const out = await pick(source.getPageIndices().filter((i) => !touched.has(i)))
    const scale = params.dpi / 72

    for (let i = 0; i < count; i++) {
      if (!touched.has(i)) continue
      onProgress?.(count + i, count * 2, `Rebuilding page ${i + 1} of ${count}`)

      const view = (await doc.getPage(i + 1)).getViewport({ scale })
      const canvas = await renderPage(doc, i, scale)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#000000'

      for (const box of boxes) {
        if (box.page !== i) continue
        // whole pixels only: a half-covered one would still show what is under it
        const left = Math.floor(box.x * view.width)
        const top = Math.floor(box.y * view.height)
        const right = Math.ceil((box.x + box.w) * view.width)
        const bottom = Math.ceil((box.y + box.h) * view.height)
        ctx.fillRect(left, top, right - left, bottom - top)
      }

      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encoding failed'))), 'image/png'),
      )
      const image = await out.embedPng(await blob.arrayBuffer())
      const size: [number, number] = [view.width / scale, view.height / scale]
      // the canvas is rounded up to whole pixels, so it is a hair over the page
      const width = canvas.width / scale
      const height = canvas.height / scale
      out.insertPage(i, size).drawImage(image, { x: 0, y: size[1] - height, width, height })

      // let the UI breathe between pages
      await new Promise((r) => setTimeout(r, 0))
    }

    // a redacted document should not advertise its own history
    out.setProducer('Klyro')
    out.setCreator('Klyro')

    return {
      file: await savePdf(out, `${baseName(file.name)}-redacted.pdf`),
      sourceName: file.name,
      sourceSize: file.size,
      covered,
      rebuilt: touched.size,
      note: `${covered} covered · ${plural(touched.size, 'page')} rebuilt`,
      warning: warningFor(missing, doubtful),
    }
  } finally {
    closePdf(doc)
  }
}
