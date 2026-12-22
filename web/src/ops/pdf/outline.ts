import type { PDFDict, PDFDocument, PDFObject, PDFRef } from 'pdf-lib'
import { pdfLib } from './load'
import { destinationResolver, textReader } from './walk'

/** One bookmark. The tree is plain data, so a page can edit it freely. */
export interface OutlineNode {
  title: string
  /** 0-based page it opens; null when it leads elsewhere (a web link) or nowhere */
  page: number | null
  children: OutlineNode[]
  /** shown folded shut when the file opens */
  closed?: boolean
  /**
   * What the file said, kept so an untouched bookmark still lands on the exact
   * spot and zoom it was made with. Used only while `page` is unchanged.
   */
  original?: { page: number | null; entries: Record<string, PDFObject> }
}

/** Entries carried over from an existing bookmark: target, colour and weight. */
const TARGET = ['Dest', 'A'] as const
const LOOK = ['C', 'F'] as const

/** Far beyond any real document; stops a hostile file from hanging the tab. */
const MAX_BOOKMARKS = 50_000

export async function readOutline(doc: PDFDocument): Promise<OutlineNode[]> {
  const { PDFDict, PDFName, PDFNumber } = await pdfLib()
  const text = await textReader()
  const pageOf = await destinationResolver(doc)
  const seen = new Set<PDFDict>()

  const level = (parent: PDFDict, depth: number): OutlineNode[] => {
    const nodes: OutlineNode[] = []
    let item = parent.lookup(PDFName.of('First'))
    while (item instanceof PDFDict && !seen.has(item) && seen.size < MAX_BOOKMARKS) {
      seen.add(item)
      const entries: Record<string, PDFObject> = {}
      for (const key of [...TARGET, ...LOOK]) {
        const value = item.get(PDFName.of(key))
        if (value) entries[key] = value
      }
      const page = pageOf(entries.Dest ?? entries.A)
      const count = item.lookup(PDFName.of('Count'))
      const children = depth < 64 ? level(item, depth + 1) : []
      nodes.push({
        title: (text(item.lookup(PDFName.of('Title'))) ?? '').trim(),
        page,
        children,
        closed: children.length > 0 && count instanceof PDFNumber && count.asNumber() < 0,
        original: { page, entries },
      })
      item = item.lookup(PDFName.of('Next'))
    }
    return nodes
  }

  const root = doc.catalog.lookup(PDFName.of('Outlines'))
  return root instanceof PDFDict ? level(root, 0) : []
}

/** Drops the old bookmark objects, so removed titles do not linger in the file. */
async function deleteOutline(doc: PDFDocument) {
  const { PDFDict, PDFName, PDFRef } = await pdfLib()
  const seen = new Set<PDFRef>()
  const queue: (PDFObject | undefined)[] = [doc.catalog.get(PDFName.of('Outlines'))]
  while (queue.length) {
    const ref = queue.pop()
    const dict = ref instanceof PDFRef ? doc.context.lookup(ref) : ref
    if (!(dict instanceof PDFDict)) continue
    if (ref instanceof PDFRef) {
      if (seen.has(ref)) continue
      seen.add(ref)
    }
    queue.push(dict.get(PDFName.of('First')), dict.get(PDFName.of('Next')))
  }
  for (const ref of seen) doc.context.delete(ref)
  doc.catalog.delete(PDFName.of('Outlines'))
}

/** Replaces the document's bookmarks. An empty tree removes them. */
export async function writeOutline(doc: PDFDocument, tree: OutlineNode[]): Promise<void> {
  const { PDFHexString, PDFName, PDFNumber } = await pdfLib()
  await deleteOutline(doc)
  const openWithBookmarks = PDFName.of('UseOutlines')
  if (!tree.length) {
    // a file told to open with its bookmark panel showing would open it empty
    if (doc.catalog.get(PDFName.of('PageMode')) === openWithBookmarks) {
      doc.catalog.delete(PDFName.of('PageMode'))
    }
    return
  }

  const pages = doc.getPages()
  /** Links one level together; returns its ends and how many rows show when open. */
  const build = (nodes: OutlineNode[], parent: PDFRef) => {
    const refs = nodes.map(() => doc.context.nextRef())
    let visible = nodes.length
    nodes.forEach((node, i) => {
      const dict: PDFDict = doc.context.obj({})
      dict.set(PDFName.of('Title'), PDFHexString.fromText(node.title))
      dict.set(PDFName.of('Parent'), parent)
      if (i > 0) dict.set(PDFName.of('Prev'), refs[i - 1])
      if (i < refs.length - 1) dict.set(PDFName.of('Next'), refs[i + 1])

      const kept = node.original?.entries ?? {}
      for (const key of LOOK) if (kept[key]) dict.set(PDFName.of(key), kept[key])
      if (node.original && node.original.page === node.page) {
        for (const key of TARGET) if (kept[key]) dict.set(PDFName.of(key), kept[key])
      } else if (node.page !== null && pages[node.page]) {
        const page = pages[node.page]
        // the top of the page at whatever zoom the reader already has
        const top = page.getCropBox().y + page.getCropBox().height
        dict.set(PDFName.of('Dest'), doc.context.obj([page.ref, 'XYZ', null, top, null]))
      }

      if (node.children.length) {
        const inner = build(node.children, refs[i])
        dict.set(PDFName.of('First'), inner.first)
        dict.set(PDFName.of('Last'), inner.last)
        dict.set(PDFName.of('Count'), PDFNumber.of(node.closed ? -inner.visible : inner.visible))
        if (!node.closed) visible += inner.visible
      }
      doc.context.assign(refs[i], dict)
    })
    return { first: refs[0], last: refs[refs.length - 1], visible }
  }

  const rootRef = doc.context.nextRef()
  const top = build(tree, rootRef)
  doc.context.assign(
    rootRef,
    doc.context.obj({ Type: 'Outlines', First: top.first, Last: top.last, Count: top.visible }),
  )
  doc.catalog.set(PDFName.of('Outlines'), rootRef)
}

/** The tree as one list in reading order, each with its depth. */
export function flattenOutline(
  tree: OutlineNode[],
  depth = 0,
): { node: OutlineNode; depth: number }[] {
  return tree.flatMap((node) => [{ node, depth }, ...flattenOutline(node.children, depth + 1)])
}
