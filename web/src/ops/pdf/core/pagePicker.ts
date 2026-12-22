import type {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFPage,
  PDFPageLeaf,
  PDFRawStream,
  PDFRef,
} from 'pdf-lib'
import { pdfLib } from './load'
import type { Lib } from './margins'
import { destinationResolver, readAnnotations, readNameTree, textReader } from './walk'

/* ---------- page tree ---------- */

const INHERITED = ['Resources', 'MediaBox', 'CropBox', 'Rotate']

/** A page can lean on its parent for these; moving it means writing them down. */
export function writeInherited(lib: Lib, leaf: PDFPageLeaf, onto: PDFPageLeaf) {
  for (const name of INHERITED) {
    const key = lib.PDFName.of(name)
    const value = leaf.getInheritableAttribute(key)
    if (value && !onto.get(key)) onto.set(key, value)
  }
}

/** Makes these pages, in this order, the whole document. */
export function setPages(lib: Lib, doc: PDFDocument, refs: PDFRef[]) {
  const { PDFName, PDFNumber } = lib
  const root = doc.catalog.Pages()
  const rootRef = doc.catalog.get(PDFName.of('Pages')) as PDFRef
  for (const ref of refs) (doc.context.lookup(ref) as PDFPageLeaf).setParent(rootRef)
  for (const name of INHERITED) root.delete(PDFName.of(name))
  root.set(PDFName.of('Kids'), doc.context.obj(refs))
  root.set(PDFName.of('Count'), PDFNumber.of(refs.length))
}

/** Forgets every object nothing points at any more, so it is not saved. */
export function dropUnreachable(lib: Lib, doc: PDFDocument) {
  const { PDFArray, PDFDict, PDFRef, PDFStream } = lib
  const { context } = doc
  const { Root, Info, Encrypt, ID } = context.trailerInfo
  const kept = new Set<PDFRef>()
  const queue: (PDFObject | undefined)[] = [Root, Info, Encrypt, ID]
  while (queue.length) {
    const object = queue.pop()
    if (object instanceof PDFRef) {
      if (kept.has(object)) continue
      kept.add(object)
      queue.push(context.lookup(object))
    } else if (object instanceof PDFStream) {
      for (const value of object.dict.values()) queue.push(value)
    } else if (object instanceof PDFDict) {
      for (const value of object.values()) queue.push(value)
    } else if (object instanceof PDFArray) {
      for (const value of object.asArray()) queue.push(value)
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!kept.has(ref)) context.delete(ref)
  }
}

/* ---------- taking some pages out into a new file ---------- */

export function contentStreams(lib: Lib, leaf: PDFPageLeaf): PDFRawStream[] {
  const contents = leaf.Contents()
  const parts =
    contents instanceof lib.PDFArray
      ? contents.asArray().map((part) => leaf.context.lookup(part))
      : [contents]
  return parts.filter((part): part is PDFRawStream => part instanceof lib.PDFRawStream)
}

export function decodeContents(lib: Lib, leaf: PDFPageLeaf): Uint8Array {
  const parts = contentStreams(lib, leaf).map((s) => lib.decodePDFRawStream(s).decode())
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length + 1, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    // a stream may end mid-line; two must never run into one word
    out[at + part.length] = 10
    at += part.length + 1
  }
  return out
}

/**
 * Some programs give every page one shared list of all the pictures in the
 * file. Taken as it is, a single page would carry every picture with it.
 */
function ownPictures(lib: Lib, leaf: PDFPageLeaf): PDFDict | undefined {
  const { PDFDict, PDFName, PDFStream } = lib
  const resources = leaf.Resources()
  const pictures = resources?.lookup(PDFName.of('XObject'))
  if (!resources || !(pictures instanceof PDFDict)) return undefined

  // drawings and drawn fonts without a list of their own use the page's
  const borrows = (dict: PDFDict) => !dict.has(PDFName.of('Resources'))
  for (const [, value] of pictures.entries()) {
    const object = leaf.context.lookup(value)
    if (!(object instanceof PDFStream)) return undefined
    const form = object.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Form')
    if (form && borrows(object.dict)) return undefined
  }
  const fonts = resources.lookup(PDFName.of('Font'))
  if (fonts instanceof PDFDict) {
    for (const key of fonts.keys()) {
      const font = fonts.lookup(key)
      if (
        font instanceof PDFDict &&
        font.lookup(PDFName.of('Subtype')) === PDFName.of('Type3') &&
        borrows(font)
      ) {
        return undefined
      }
    }
  }

  let text: string
  try {
    text = new TextDecoder('latin1').decode(decodeContents(lib, leaf))
  } catch {
    return undefined
  }
  const named = new Set<PDFName>()
  for (const [, name] of text.matchAll(/\/([^\s/<>[\](){}%]+)/g)) named.add(PDFName.of(name))
  const used = leaf.context.obj({})
  for (const [name, value] of pictures.entries()) if (named.has(name)) used.set(name, value)
  const copy = resources.clone()
  copy.set(PDFName.of('XObject'), used)
  return copy
}

/** Where a link leads, as an array, whichever way the file spells it. */
async function destinationArrays(lib: Lib, doc: PDFDocument) {
  const { PDFArray, PDFDict, PDFName } = lib
  const text = await textReader()
  const named = new Map<string, PDFObject>()
  const old = doc.catalog.lookup(PDFName.of('Dests'))
  if (old instanceof PDFDict) {
    for (const [key, value] of old.entries()) named.set(key.decodeText(), value)
  }
  for (const entry of await readNameTree(doc, 'Dests')) named.set(entry.name, entry.value)

  return (value: PDFObject | undefined): PDFArray | undefined => {
    let at = doc.context.lookup(value)
    for (let hop = 0; hop < 8; hop++) {
      if (at instanceof PDFArray) return at
      if (at instanceof PDFDict) at = at.lookup(PDFName.of('D'))
      else {
        const name = text(at)
        if (name === undefined) return undefined
        at = doc.context.lookup(named.get(name))
      }
    }
    return undefined
  }
}

const FIELD_KEYS = ['DA', 'DR', 'Q', 'NeedAppearances'] as const

/**
 * Copies chosen pages into new documents, as often as asked.
 *
 * pdf-lib's own copyPages follows links to the pages they lead to and brings
 * those along unseen, which is no good to someone splitting a file to make it
 * smaller. Here a link to a page that came along still works, and one to a page
 * that did not is left out. Form fields stay fillable.
 */
export async function pagePicker(
  doc: PDFDocument,
  pages: { leaf: PDFPageLeaf; ref: PDFRef }[] = doc
    .getPages()
    .map((page) => ({ leaf: page.node, ref: page.ref })),
) {
  const lib = await pdfLib()
  const { PDFArray, PDFDict, PDFDocument, PDFName, PDFNull, PDFObjectCopier, PDFRef } = lib
  const pageOf = await destinationResolver(doc)
  const arrayOf = await destinationArrays(lib, doc)
  const annotations = pages.map(() => [] as Awaited<ReturnType<typeof readAnnotations>>)
  for (const a of await readAnnotations(doc)) annotations[a.page]?.push(a)

  // only a list used by more than one page can hold another page's pictures
  const sharing = new Map<PDFObject, number>()
  const pictureList = (leaf: PDFPageLeaf) => leaf.Resources()?.lookup(PDFName.of('XObject'))
  for (const { leaf } of pages) {
    const list = pictureList(leaf)
    if (list) sharing.set(list, (sharing.get(list) ?? 0) + 1)
  }
  const resources = new Map<number, PDFDict | undefined>()
  /** Set only when the page's own list was cut down to what it uses. */
  const resourcesOf = (index: number) => {
    if (!resources.has(index)) {
      const { leaf } = pages[index]
      const list = pictureList(leaf)
      const shared = list && (sharing.get(list) ?? 0) > 1
      resources.set(index, shared ? ownPictures(lib, leaf) : undefined)
    }
    return resources.get(index)
  }

  const fieldRoot = (widget: PDFDict, ref: PDFRef): PDFRef => {
    let top = ref
    let dict: PDFObject | undefined = widget
    for (let depth = 0; dict instanceof PDFDict && depth < 32; depth++) {
      const parent = dict.get(PDFName.of('Parent'))
      if (!(parent instanceof PDFRef)) break
      top = parent
      dict = doc.context.lookup(parent)
    }
    return top
  }

  const copyTo = (out: PDFDocument, indices: number[]) => {
    const kept = new Set(indices)
    const copier = PDFObjectCopier.for(doc.context, out.context)
    // what the copier already knows it does not follow, so pages staying behind
    // are answered for in advance
    const known = (copier as unknown as { traversedObjects: Map<PDFObject, PDFObject> })
      .traversedObjects
    const staying = new Set(indices.flatMap((i) => annotations[i].map((a) => a.ref)))
    pages.forEach(({ ref }, i) => {
      if (kept.has(i)) return
      known.set(ref, PDFNull)
      for (const a of annotations[i]) {
        if (a.ref && !staying.has(a.ref)) known.set(a.ref, PDFNull)
      }
    })
    const refs = indices.map((i) => {
      const ref = out.context.nextRef()
      known.set(pages[i].ref, ref)
      return ref
    })

    const roots = new Set<PDFRef>()
    indices.forEach((index, at) => {
      const { leaf } = pages[index]
      const page = leaf.clone()
      writeInherited(lib, leaf, page)
      const own = resourcesOf(index)
      if (own) page.set(PDFName.of('Resources'), own)
      // article threads and tag numbers mean nothing outside the old document
      for (const key of ['B', 'StructParents']) page.delete(PDFName.of(key))

      if (annotations[index].length) {
        const list = doc.context.obj([])
        for (const { dict, ref, subtype } of annotations[index]) {
          const action = dict.lookup(PDFName.of('A'))
          const goTo =
            action instanceof PDFDict && action.lookup(PDFName.of('S')) === PDFName.of('GoTo')
          const target = dict.get(PDFName.of('Dest')) ?? (goTo ? action : undefined)
          const to = subtype === 'Link' && target ? pageOf(target) : null
          if (to !== null) {
            if (!kept.has(to)) continue
            const place = arrayOf(target)?.clone()
            if (place) {
              place.set(0, pages[to].ref)
              const link = dict.clone()
              link.delete(PDFName.of('A'))
              link.set(PDFName.of('Dest'), place)
              list.push(link)
              continue
            }
          }
          if (subtype === 'Widget' && ref) roots.add(fieldRoot(dict, ref))
          list.push(ref ?? dict)
        }
        page.set(PDFName.of('Annots'), list)
      }
      out.context.assign(refs[at], copier.copy(page))
    })
    return { refs, roots, copier }
  }

  /** Copies pages into a document that has others; `addPage` puts them in place. */
  const copyInto = (out: PDFDocument, indices = pages.map((_, i) => i)): PDFPage[] =>
    copyTo(out, indices).refs.map((ref) =>
      lib.PDFPage.of(out.context.lookup(ref) as PDFPageLeaf, ref, out),
    )

  const pick = async (indices: number[]): Promise<PDFDocument> => {
    const out = await PDFDocument.create()
    const { refs, roots, copier } = copyTo(out, indices)
    setPages(lib, out, refs)

    // which layers are switched off is said once, for the whole document
    const layers = doc.catalog.get(PDFName.of('OCProperties'))
    if (layers) out.catalog.set(PDFName.of('OCProperties'), copier.copy(layers))

    const form = doc.catalog.lookup(PDFName.of('AcroForm'))
    if (form instanceof PDFDict && roots.size) {
      const fields = [...roots].map((ref) => copier.copy(ref))
      /** False when every box the field had was on a page left behind. */
      const prune = (field: PDFObject | undefined, depth: number): boolean => {
        if (!(field instanceof PDFDict)) return false
        const kids = field.lookup(PDFName.of('Kids'))
        if (!(kids instanceof PDFArray) || depth > 32) return true
        const left = kids.asArray().filter((kid) => prune(out.context.lookup(kid), depth + 1))
        field.set(PDFName.of('Kids'), out.context.obj(left))
        return left.length > 0
      }
      const copy = out.context.obj({ Fields: fields })
      for (const field of fields) prune(out.context.lookup(field), 0)
      for (const key of FIELD_KEYS) {
        const value = form.get(PDFName.of(key))
        if (value) copy.set(PDFName.of(key), copier.copy(value))
      }
      out.catalog.set(PDFName.of('AcroForm'), out.context.register(copy))
      // a field of a page left behind takes its answer out of the file with it
      dropUnreachable(lib, out)
    }
    return out
  }
  return { pick, copyInto, resourcesOf }
}
