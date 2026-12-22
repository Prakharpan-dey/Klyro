import type { PDFDict, PDFDocument, PDFObject, PDFRawStream, PDFRef } from 'pdf-lib'
import type { OutputFile } from '@/ops/types'
import { baseName } from '@/ops/names'
import { loadPdf, pdfLib, savePdf } from '../core/load'
import { collectGarbagePdf } from '../core/qpdf'
import { safeFileName } from '../pages/splitOutline'
import { readAnnotations, readNameTree, textReader } from '../core/walk'

/**
 * Files carried inside a PDF.
 *
 * They hang in three places: a list on the document, paperclips on a page, and
 * "associated files", used by e-invoices. One file is often in two of them at
 * once, so they are matched up here and shown once.
 */

export interface Attachment {
  /** position in the list; the same each time the same file is read */
  id: number
  /** base name only: the stored name may be a whole path */
  name: string
  description?: string
  /** 0-based pages it is clipped to; empty when it belongs to the document */
  pages: number[]
  /** bytes once unpacked, as recorded in the PDF */
  size?: number
  /** unpacks the file, exactly as it was put in */
  read: () => Promise<Uint8Array>
}

interface Found {
  spec: PDFDict
  ref?: PDFRef
  stream: PDFRawStream
  names: string[]
  pages: number[]
}

const EF_KEYS = ['UF', 'F', 'Unix', 'Mac', 'DOS']

/** Every embedded file, once each, in an order that depends only on the PDF. */
async function collect(doc: PDFDocument): Promise<Found[]> {
  const { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef } = await pdfLib()
  const text = await textReader()
  const found = new Map<PDFObject, Found>()

  const take = (value: PDFObject | undefined, ref?: PDFRef, key?: string, page?: number) => {
    if (!(value instanceof PDFDict)) return
    let entry = found.get(value)
    if (!entry) {
      const files = value.lookup(PDFName.of('EF'))
      if (!(files instanceof PDFDict)) return // only names a file kept elsewhere
      const stream = EF_KEYS.map((k) => files.lookup(PDFName.of(k))).find(
        (s) => s instanceof PDFRawStream,
      )
      if (!stream) return
      const names = EF_KEYS.map((k) => text(value.lookup(PDFName.of(k))))
      entry = { spec: value, ref, stream, names: names.filter((n) => n !== undefined), pages: [] }
      found.set(value, entry)
    }
    if (key) entry.names.push(key)
    if (page !== undefined && !entry.pages.includes(page)) entry.pages.push(page)
  }
  const takeList = (holder: PDFDict) => {
    const list = holder.lookup(PDFName.of('AF'))
    if (!(list instanceof PDFArray)) return
    for (let i = 0; i < list.size(); i++) {
      const raw = list.get(i)
      take(list.lookup(i), raw instanceof PDFRef ? raw : undefined)
    }
  }

  for (const e of await readNameTree(doc, 'EmbeddedFiles')) take(e.value, e.ref, e.name)
  for (const { dict, subtype, page } of await readAnnotations(doc)) {
    if (subtype !== 'FileAttachment') continue
    const raw = dict.get(PDFName.of('FS'))
    take(doc.context.lookup(raw), raw instanceof PDFRef ? raw : undefined, undefined, page)
  }
  takeList(doc.catalog)
  for (const page of doc.getPages()) takeList(page.node)
  return [...found.values()]
}

/** The last part of a stored name, which may be a path from any system. */
export function attachmentName(names: string[]): string {
  for (const name of names) {
    const last = name.split(/[/\\]/).findLast((part) => part.trim())
    const safe = last && safeFileName(last, '')
    if (safe) return safe
  }
  return 'attachment'
}

async function unpack(stream: PDFRawStream, name: string): Promise<Uint8Array> {
  const { PDFArray, PDFDict, PDFName, PDFNumber, decodePDFRawStream } = await pdfLib()
  const failed = `${name} is stored in a way that could not be unpacked`
  // a "predictor" reorders bytes before packing; pdf-lib would skip undoing it
  // and hand back a wrong file without a word
  const parms = stream.dict.lookup(PDFName.of('DecodeParms'))
  const each = parms instanceof PDFArray ? parms.asArray() : [parms]
  for (const raw of each) {
    const parm = stream.dict.context.lookup(raw)
    const predictor = parm instanceof PDFDict ? parm.lookup(PDFName.of('Predictor')) : undefined
    if (predictor instanceof PDFNumber && predictor.asNumber() > 1) throw new Error(failed)
  }
  try {
    // a copy: the decoder may hand back a view of its own buffer
    return decodePDFRawStream(stream).decode().slice()
  } catch {
    throw new Error(failed)
  }
}

export async function readAttachments(file: File): Promise<Attachment[]> {
  const doc = await loadPdf(file)
  const { PDFDict, PDFName, PDFNumber } = await pdfLib()
  const text = await textReader()
  return (await collect(doc)).map((entry, id) => {
    const params = entry.stream.dict.lookup(PDFName.of('Params'))
    const size = params instanceof PDFDict ? params.lookup(PDFName.of('Size')) : undefined
    const name = attachmentName(entry.names)
    return {
      id,
      name,
      description: text(entry.spec.lookup(PDFName.of('Desc')))?.trim() || undefined,
      pages: entry.pages,
      size: size instanceof PDFNumber ? size.asNumber() : undefined,
      read: () => unpack(entry.stream, name),
    }
  })
}

/** Names for new files that clash neither with what stays nor with each other. */
export function namesForAdded(kept: string[], added: string[]): string[] {
  const taken = new Set(kept.map((n) => n.toLowerCase()))
  return added.map((raw) => {
    const name = attachmentName([raw])
    const dot = name.lastIndexOf('.')
    const [stem, ending] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let free = name
    for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${stem} (${i})${ending}`
    taken.add(free.toLowerCase())
    return free
  })
}

/** Rewrites the document's list of files as one flat, sorted list, as the format asks. */
async function writeEmbeddedFiles(doc: PDFDocument, entries: { name: string; value: PDFObject }[]) {
  const { PDFDict, PDFHexString, PDFName } = await pdfLib()
  let names = doc.catalog.lookup(PDFName.of('Names'))
  if (!entries.length) {
    if (names instanceof PDFDict) names.delete(PDFName.of('EmbeddedFiles'))
    return
  }
  if (!(names instanceof PDFDict)) {
    names = doc.context.obj({})
    doc.catalog.set(PDFName.of('Names'), names)
  }
  const keyed = entries.map(({ name, value }) => {
    const plain = /^[\x20-\x7E]*$/.test(name)
    const hex = [...name].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    const key = plain ? PDFHexString.of(hex) : PDFHexString.fromText(name)
    return { key, order: key.asString().toLowerCase(), value }
  })
  keyed.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0))
  const list = doc.context.obj(keyed.flatMap(({ key, value }) => [key, value]))
  ;(names as PDFDict).set(PDFName.of('EmbeddedFiles'), doc.context.obj({ Names: list }))
}

/** Takes the files out of every place that mentions them, and drops their data. */
async function unlink(doc: PDFDocument, gone: Found[], kept: Found[]) {
  const { PDFArray, PDFDict, PDFName, PDFRef, PDFStream } = await pdfLib()
  const specs = new Set<PDFObject>(gone.map((g) => g.spec))
  const isGone = (value: PDFObject | undefined) => {
    const target = doc.context.lookup(value)
    return Boolean(target && specs.has(target))
  }

  // a paperclip, and the note window that belongs to it
  const drop = new Map<number, Set<PDFObject>>()
  for (const { dict, subtype, page } of await readAnnotations(doc)) {
    if (subtype !== 'FileAttachment' || !isGone(dict.get(PDFName.of('FS')))) continue
    const set = drop.get(page) ?? new Set()
    set.add(dict)
    const popup = dict.lookup(PDFName.of('Popup'))
    if (popup) set.add(popup)
    drop.set(page, set)
  }
  for (const [index, dicts] of drop) {
    const { node } = doc.getPage(index)
    const annots = node.Annots()!.asArray()
    const stay = annots.filter((raw) => {
      const dict = doc.context.lookup(raw)
      if (!dict || !dicts.has(dict)) return true
      if (raw instanceof PDFRef) doc.context.delete(raw)
      return false
    })
    if (stay.length) node.set(PDFName.of('Annots'), doc.context.obj(stay))
    else node.delete(PDFName.of('Annots'))
  }

  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFStream ? object.dict : object
    if (!(dict instanceof PDFDict)) continue
    const list = dict.lookup(PDFName.of('AF'))
    if (!(list instanceof PDFArray)) continue
    const stay = list.asArray().filter((raw) => !isGone(raw))
    if (stay.length === list.size()) continue
    if (stay.length) dict.set(PDFName.of('AF'), doc.context.obj(stay))
    else dict.delete(PDFName.of('AF'))
  }

  /** the data itself, under every name it goes by, and any "related files" beside it */
  const dataOf = ({ spec }: Found) => {
    const refs: PDFRef[] = []
    const gather = (value: PDFObject | undefined, depth: number) => {
      if (value instanceof PDFRef) {
        const target = doc.context.lookup(value)
        if (target instanceof PDFStream) refs.push(value)
        else if (depth < 4) gather(target, depth + 1)
      } else if (value instanceof PDFArray && depth < 4) {
        for (const item of value.asArray()) gather(item, depth + 1)
      } else if (value instanceof PDFDict && depth < 4) {
        for (const item of value.values()) gather(item, depth + 1)
      }
    }
    gather(spec.get(PDFName.of('EF')), 0)
    gather(spec.get(PDFName.of('RF')), 0)
    return refs
  }
  const needed = new Set(kept.flatMap(dataOf))
  for (const entry of gone) {
    // deleted outright, in case something unusual still points at them
    for (const ref of dataOf(entry)) if (!needed.has(ref)) doc.context.delete(ref)
    if (entry.ref) doc.context.delete(entry.ref)
  }

  if (!kept.length) {
    // these would make a reader open on an empty list of files
    doc.catalog.delete(PDFName.of('Collection'))
    if (doc.catalog.get(PDFName.of('PageMode')) === PDFName.of('UseAttachments')) {
      doc.catalog.delete(PDFName.of('PageMode'))
    }
  }
}

export interface AttachmentChanges {
  /** ids from readAttachments on the same file */
  remove: number[]
  add: File[]
}

export async function changeAttachments(
  file: File,
  { remove, add }: AttachmentChanges,
): Promise<OutputFile> {
  if (!remove.length && !add.length) throw new Error('Nothing to add or remove')
  const doc = await loadPdf(file)
  const { PDFHexString, PDFName } = await pdfLib()
  const all = await collect(doc)
  const gone = all.filter((_, id) => remove.includes(id))
  const kept = all.filter((_, id) => !remove.includes(id))
  const goneSpecs = new Set<PDFObject>(gone.map((g) => g.spec))

  const listed = (await readNameTree(doc, 'EmbeddedFiles'))
    .filter((e) => !goneSpecs.has(e.value))
    .map((e) => ({ name: e.name, value: (e.ref ?? e.value) as PDFObject }))
  if (gone.length) await unlink(doc, gone, kept)

  // the key a file is listed under may differ from the name it shows
  const taken = [...kept.map((k) => attachmentName(k.names)), ...listed.map((e) => e.name)]
  const names = namesForAdded(
    taken,
    add.map((f) => f.name),
  )
  for (const [i, extra] of add.entries()) {
    const bytes = new Uint8Array(await extra.arrayBuffer())
    const stream = doc.context.flateStream(bytes, {
      Type: 'EmbeddedFile',
      ...(extra.type ? { Subtype: extra.type } : {}),
      Params: { Size: bytes.length },
    })
    const data = doc.context.register(stream)
    const title = PDFHexString.fromText(names[i])
    const spec = doc.context.obj({ Type: 'Filespec', EF: { F: data, UF: data } })
    spec.set(PDFName.of('F'), title)
    spec.set(PDFName.of('UF'), title)
    listed.push({ name: names[i], value: doc.context.register(spec) })
  }
  await writeEmbeddedFiles(doc, listed)

  const outName = `${baseName(file.name)}-attachments.pdf`
  let result = await savePdf(doc, outName)
  let warning: string | undefined
  if (gone.length) {
    try {
      result = new File([(await collectGarbagePdf(result)).file], outName, {
        type: 'application/pdf',
      })
    } catch {
      warning =
        'Removed, but the file could not be rebuilt, so names or notes about the removed files may remain in it.'
    }
  }
  const total = kept.length + add.length
  return {
    file: result,
    sourceName: file.name,
    sourceSize: file.size,
    note: total ? `${total} file${total === 1 ? '' : 's'} inside` : 'no files inside',
    warning,
  }
}
