import type { PDFDict, PDFDocument, PDFObject, PDFRef } from 'pdf-lib'
import { pdfLib } from './load'

/**
 * Safe ways to look around inside a PDF.
 *
 * Any entry may be a reference to an object somewhere else, may be missing, or
 * may loop back on itself in a damaged file. These follow the references, skip
 * what is not the right kind of thing, and never visit a node twice.
 */

/** Text out of a PDF string of either kind; undefined for anything else. */
export async function textReader() {
  const { PDFString, PDFHexString, PDFName } = await pdfLib()
  return (value: PDFObject | undefined): string | undefined => {
    if (value instanceof PDFString || value instanceof PDFHexString) return value.decodeText()
    if (value instanceof PDFName) return value.decodeText()
    return undefined
  }
}

export interface NamedEntry {
  name: string
  /** the value, with any reference already followed */
  value: PDFObject
  /** where the value lives when it is an object of its own */
  ref?: PDFRef
}

/** Every entry of one of the catalogue's name trees, e.g. "EmbeddedFiles" or "Dests". */
export async function readNameTree(doc: PDFDocument, tree: string): Promise<NamedEntry[]> {
  const { PDFArray, PDFDict, PDFName, PDFRef } = await pdfLib()
  const text = await textReader()
  const names = doc.catalog.lookup(PDFName.of('Names'))
  const root = names instanceof PDFDict ? names.lookup(PDFName.of(tree)) : undefined

  const found: NamedEntry[] = []
  const seen = new Set<PDFObject>()
  const queue: (PDFObject | undefined)[] = [root]
  while (queue.length) {
    const node = queue.shift()
    if (!(node instanceof PDFDict) || seen.has(node)) continue
    seen.add(node)

    const pairs = node.lookup(PDFName.of('Names'))
    if (pairs instanceof PDFArray) {
      for (let i = 0; i + 1 < pairs.size(); i += 2) {
        const name = text(pairs.lookup(i))
        const raw = pairs.get(i + 1)
        const value = doc.context.lookup(raw)
        if (name === undefined || !value) continue
        found.push({ name, value, ref: raw instanceof PDFRef ? raw : undefined })
      }
    }
    const kids = node.lookup(PDFName.of('Kids'))
    if (kids instanceof PDFArray) {
      for (let i = 0; i < kids.size(); i++) queue.push(kids.lookup(i))
    }
  }
  return found
}

export interface PageAnnotation {
  /** 0-based */
  page: number
  /** position in that page's own list */
  index: number
  dict: PDFDict
  /** e.g. "Link", "Widget", "FileAttachment" */
  subtype: string
  ref?: PDFRef
}

/** Every annotation in the document, in page order. */
export async function readAnnotations(doc: PDFDocument): Promise<PageAnnotation[]> {
  const { PDFArray, PDFDict, PDFName, PDFRef } = await pdfLib()
  const text = await textReader()
  const found: PageAnnotation[] = []
  doc.getPages().forEach((page, pageIndex) => {
    const list = page.node.lookup(PDFName.of('Annots'))
    if (!(list instanceof PDFArray)) return
    for (let i = 0; i < list.size(); i++) {
      const dict = list.lookup(i)
      if (!(dict instanceof PDFDict)) continue
      const raw = list.get(i)
      found.push({
        page: pageIndex,
        index: i,
        dict,
        subtype: text(dict.lookup(PDFName.of('Subtype'))) ?? '',
        ref: raw instanceof PDFRef ? raw : undefined,
      })
    }
  })
  return found
}

export interface StoredStream {
  ref: PDFRef
  dict: PDFDict
  /** size as stored in the file, still compressed */
  bytes: number
  type?: string
  subtype?: string
}

/** Every stream in the file with the space it takes, largest first. */
export async function readStreams(doc: PDFDocument): Promise<StoredStream[]> {
  const { PDFName, PDFStream } = await pdfLib()
  const text = await textReader()
  const found: StoredStream[] = []
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) continue
    found.push({
      ref,
      dict: object.dict,
      bytes: object.getContentsSize(),
      type: text(object.dict.lookup(PDFName.of('Type'))),
      subtype: text(object.dict.lookup(PDFName.of('Subtype'))),
    })
  }
  return found.sort((a, b) => b.bytes - a.bytes)
}

/**
 * Turns a destination of any kind (an array, a name, a string, a dictionary
 * wrapping one, or a GoTo action) into a 0-based page number.
 */
export async function destinationResolver(doc: PDFDocument) {
  const { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef } = await pdfLib()
  const text = await textReader()
  const pageOf = new Map(doc.getPages().map((page, i) => [page.ref, i]))
  const named = new Map((await readNameTree(doc, 'Dests')).map((e) => [e.name, e.value]))
  // PDF 1.1 files keep named destinations in a plain dictionary
  const old = doc.catalog.lookup(PDFName.of('Dests'))
  if (old instanceof PDFDict) {
    for (const [key] of old.entries()) {
      const value = old.lookup(key)
      if (value && !named.has(key.decodeText())) named.set(key.decodeText(), value)
    }
  }

  const resolve = (value: PDFObject | undefined, depth = 0): number | null => {
    if (!value || depth > 8) return null
    if (value instanceof PDFRef) return resolve(doc.context.lookup(value), depth + 1)
    if (value instanceof PDFArray) {
      if (!value.size()) return null
      const target = value.get(0)
      if (target instanceof PDFRef) return pageOf.get(target) ?? null
      if (target instanceof PDFNumber) {
        const page = target.asNumber()
        return page >= 0 && page < doc.getPageCount() ? page : null
      }
      return null
    }
    if (value instanceof PDFDict) {
      const action = text(value.lookup(PDFName.of('S')))
      if (action && action !== 'GoTo') return null
      return resolve(value.get(PDFName.of('D')), depth + 1)
    }
    const name = text(value)
    return name === undefined ? null : resolve(named.get(name), depth + 1)
  }
  return (value: PDFObject | undefined) => resolve(value)
}
