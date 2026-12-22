import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { dropUnreachable } from './pagePicker'
import { flattenOutline, readOutline, writeOutline, type OutlineNode } from './outline'
import { destinationResolver, readAnnotations, readNameTree, readStreams } from './walk'

const node = (title: string, page: number | null, children: OutlineNode[] = []): OutlineNode => ({
  title,
  page,
  children,
})

/** Only the parts a person edits. */
const plain = (tree: OutlineNode[]): unknown[] =>
  tree.map((n) => [n.title, n.page, Boolean(n.closed), plain(n.children)])

async function blank(pages = 5) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage([300, 400])
  return doc
}

const reload = async (doc: PDFDocument) => PDFDocument.load(await doc.save())

const TREE = [
  node('Chapter one', 0, [node('Première partie — é', 1), node('Deep', 2, [node('Deeper', 2)])]),
  { ...node('Chapter two', 3, [node('Hidden until opened', 4)]), closed: true },
]

describe('bookmarks', () => {
  it('come back the same after saving', async () => {
    const doc = await blank()
    await writeOutline(doc, TREE)
    expect(plain(await readOutline(await reload(doc)))).toEqual(plain(TREE))
  })

  it('are read the same way by an independent reader', async () => {
    const doc = await blank()
    await writeOutline(doc, TREE)
    const pdf = await getDocument({ data: await doc.save() }).promise
    const outline = await pdf.getOutline()
    expect(outline.map((o) => o.title)).toEqual(['Chapter one', 'Chapter two'])
    expect(outline[0].items[1].items[0].title).toBe('Deeper')
    expect(outline[1].count).toBe(-1)
    const target = (outline[1].dest as unknown[])[0] as { num: number; gen: number }
    expect(await pdf.getPageIndex(target)).toBe(3)
    await pdf.loadingTask.destroy()
  })

  it('are replaced, not added to, and removed titles leave the file', async () => {
    const doc = await blank()
    await writeOutline(doc, TREE)
    const again = await reload(doc)
    // the root and six bookmarks go, a root and one bookmark arrive
    const before = again.context.enumerateIndirectObjects().length
    await writeOutline(again, [node('Only', 1)])
    expect(again.context.enumerateIndirectObjects().length).toBe(before - 5)
    expect(plain(await readOutline(await reload(again)))).toEqual(plain([node('Only', 1)]))
    await writeOutline(again, [])
    expect(await readOutline(await reload(again))).toEqual([])
    expect(again.catalog.has(PDFName.of('Outlines'))).toBe(false)
  })

  it('keep a web link and an exact position when they are not moved', async () => {
    const doc = await blank()
    await writeOutline(doc, [node('Site', null), node('Spot', 2), node('Moved', 2)])
    const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict)
    const first = root.lookup(PDFName.of('First'), PDFDict)
    first.set(
      PDFName.of('A'),
      doc.context.obj({ S: 'URI', URI: PDFString.of('https://example.com') }),
    )
    const spot = first.lookup(PDFName.of('Next'), PDFDict)
    spot.set(PDFName.of('Dest'), doc.context.obj([doc.getPage(2).ref, 'XYZ', 10, 123, 2]))
    const loaded = await reload(doc)

    const tree = await readOutline(loaded)
    expect(tree.map((n) => n.page)).toEqual([null, 2, 2])
    tree[2].page = 4
    await writeOutline(loaded, tree)

    const pdf = await getDocument({ data: await loaded.save() }).promise
    const [site, kept, moved] = await pdf.getOutline()
    expect(site.url).toBe('https://example.com/')
    expect((kept.dest as unknown[]).slice(2)).toEqual([10, 123, 2])
    expect(await pdf.getPageIndex((moved.dest as { num: number; gen: number }[])[0])).toBe(4)
    await pdf.loadingTask.destroy()
  })

  it('that loop back on themselves are read once', async () => {
    const doc = await blank()
    await writeOutline(doc, [node('A', 0), node('B', 1)])
    const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict)
    const last = root.lookup(PDFName.of('Last'), PDFDict)
    last.set(PDFName.of('Next'), root.get(PDFName.of('First'))!)
    expect((await readOutline(doc)).map((n) => n.title)).toEqual(['A', 'B'])
  })

  it('flatten in reading order with their depth', () => {
    expect(flattenOutline(TREE).map((r) => r.depth)).toEqual([0, 1, 1, 2, 0, 1])
  })

  it('are an empty list in a file without any', async () => {
    expect(await readOutline(await blank())).toEqual([])
  })
})

describe('dropping what nothing points at', () => {
  it('takes a deleted web link out of the bytes and leaves the pages alone', async () => {
    const lib = await import('pdf-lib')
    const doc = await blank(2)
    await writeOutline(doc, [node('Site', null)])
    const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict)
    const action = doc.context.obj({ S: 'URI', URI: PDFString.of('https://private.example') })
    root.lookup(PDFName.of('First'), PDFDict).set(PDFName.of('A'), doc.context.register(action))
    const loaded = await reload(doc)
    const text = async () =>
      new TextDecoder('latin1').decode(await loaded.save({ useObjectStreams: false }))
    expect(await text()).toContain('private.example')
    await writeOutline(loaded, [])
    dropUnreachable(lib, loaded)
    expect(await text()).not.toContain('private.example')
    expect((await reload(loaded)).getPageCount()).toBe(2)
  })
})

describe('walking a document', () => {
  it('resolves named destinations through a nested name tree', async () => {
    const doc = await blank()
    const { context } = doc
    const leaf = context.register(
      context.obj({
        Names: [
          PDFString.of('intro'),
          context.obj([doc.getPage(1).ref, 'Fit']),
          PDFString.of('end'),
          context.obj({ D: [doc.getPage(4).ref, 'Fit'] }),
        ],
      }),
    )
    doc.catalog.set(PDFName.of('Names'), context.obj({ Dests: { Kids: [leaf] } }))
    const loaded = await reload(doc)
    expect((await readNameTree(loaded, 'Dests')).map((e) => e.name)).toEqual(['intro', 'end'])
    const pageOf = await destinationResolver(loaded)
    expect(pageOf(PDFString.of('intro'))).toBe(1)
    expect(pageOf(PDFString.of('end'))).toBe(4)
    expect(pageOf(PDFString.of('missing'))).toBeNull()
  })

  it('lists attachments, annotations and streams', async () => {
    const doc = await blank(2)
    await doc.attach(new Uint8Array([1, 2, 3]), 'notes.txt')
    doc
      .getPage(1)
      .node.set(
        PDFName.of('Annots'),
        doc.context.obj([doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9] })]),
      )
    const loaded = await reload(doc)
    expect((await readNameTree(loaded, 'EmbeddedFiles')).map((e) => e.name)).toEqual(['notes.txt'])
    expect(await readAnnotations(loaded)).toMatchObject([{ page: 1, index: 0, subtype: 'Link' }])
    const streams = await readStreams(loaded)
    expect(streams.some((s) => s.type === 'EmbeddedFile' && s.bytes > 0)).toBe(true)
  })

  it('finds nothing, quietly, in a plain file', async () => {
    const doc = await blank(1)
    expect(await readNameTree(doc, 'EmbeddedFiles')).toEqual([])
    expect(await readAnnotations(doc)).toEqual([])
  })
})
