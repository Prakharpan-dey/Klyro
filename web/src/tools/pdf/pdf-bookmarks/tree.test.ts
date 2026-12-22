import { PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { writeOutline, type OutlineNode } from '@/ops/pdf/core/outline'
import { readBookmarks } from '@/ops/pdf/pages/splitOutline'
import { saveBookmarks } from './save'
import { addRow, checkRow, editRow, movesFor, moveRow, removeRow, toRows, toTree } from './tree'

const node = (title: string, page: number | null, children: OutlineNode[] = []): OutlineNode => ({
  title,
  page,
  children,
})

//  A, A1, A1a, A2, B, C
const TREE = [
  node('A', 0, [node('A1', 1, [node('A1a', 2)]), node('A2', 3)]),
  node('B', 4),
  node('C', 5),
]
const rows = toRows(TREE)
const idOf = (title: string) => rows.find((r) => r.title === title)!.id
/** "A .A1 ..A1a" */
const shape = (list: typeof rows) =>
  list.map((r) => '.'.repeat(r.depth) + (r.title || '?')).join(' ')

describe('editing bookmarks', () => {
  it('turns a tree into rows and back', () => {
    expect(shape(rows)).toBe('A .A1 ..A1a .A2 B C')
    const plain = (t: OutlineNode[]): unknown[] =>
      t.map((n) => [n.title, n.page, plain(n.children)])
    expect(plain(toTree(rows))).toEqual(plain(TREE))
  })

  it('moves a bookmark with everything nested in it', () => {
    expect(shape(moveRow(rows, idOf('A'), 'down'))).toBe('B A .A1 ..A1a .A2 C')
    expect(shape(moveRow(rows, idOf('B'), 'up'))).toBe('B A .A1 ..A1a .A2 C')
    expect(shape(moveRow(rows, idOf('A1'), 'down'))).toBe('A .A2 .A1 ..A1a B C')
  })

  it('nests under the bookmark above and comes out after its parent', () => {
    expect(shape(moveRow(rows, idOf('B'), 'in'))).toBe('A .A1 ..A1a .A2 .B C')
    expect(shape(moveRow(rows, idOf('A1'), 'out'))).toBe('A .A2 A1 .A1a B C')
    expect(shape(moveRow(rows, idOf('A1a'), 'out'))).toBe('A .A1 .A1a .A2 B C')
  })

  it('leaves the list alone when a move is not possible', () => {
    expect(movesFor(rows, 0)).toEqual({ up: false, down: true, in: false, out: false })
    expect(moveRow(rows, idOf('A'), 'up')).toBe(rows)
    expect(moveRow(rows, idOf('C'), 'down')).toBe(rows)
    expect(moveRow(rows, idOf('A2'), 'down')).toBe(rows)
    expect(moveRow(rows, 999, 'down')).toBe(rows)
  })

  it('never makes a shape that is not a tree', () => {
    let list = rows
    const moves = ['in', 'up', 'out', 'down', 'in', 'in', 'down', 'out'] as const
    for (let i = 0; i < 400; i++) {
      list = moveRow(list, ((i * 7) % 6) + 1, moves[(i * 5 + (i >> 3)) % moves.length])
      expect(list).toHaveLength(6)
      expect(list[0].depth).toBe(0)
      list.forEach((r, k) => k && expect(r.depth).toBeLessThanOrEqual(list[k - 1].depth + 1))
    }
  })

  it('adds beside a bookmark, after what is nested in it, or at the end', () => {
    const added = addRow(rows, { title: 'New', page: '1' }, idOf('A1'))
    expect(shape(added.rows)).toBe('A .A1 ..A1a .New .A2 B C')
    expect(rows.some((r) => r.id === added.id)).toBe(false)
    expect(shape(addRow(rows, { title: 'New', page: '1' }).rows)).toBe('A .A1 ..A1a .A2 B C New')
  })

  it('deletes a bookmark with what is nested in it', () => {
    expect(shape(removeRow(rows, idOf('A')))).toBe('B C')
    expect(shape(removeRow(rows, idOf('A1a')))).toBe('A .A1 .A2 B C')
  })

  it('refuses empty titles and pages that do not exist', () => {
    const row = rows[0]
    expect(checkRow(row, 6)).toEqual({})
    expect(checkRow({ ...row, title: '  ' }, 6).title).toBeTruthy()
    for (const page of ['', '0', '7', '1.5', '-1', 'two']) {
      expect(checkRow({ ...row, page }, 6).page, page).toBeTruthy()
    }
    // a web link has no page and needs none
    const link = { ...row, page: '', original: { page: null, entries: {} } }
    expect(checkRow(link, 6)).toEqual({})
  })
})

describe('saving bookmarks', () => {
  async function fixture() {
    const doc = await PDFDocument.create()
    for (let i = 0; i < 6; i++) doc.addPage([300, 400])
    await writeOutline(doc, [node('Site', null), ...TREE])
    const root = doc.catalog.lookup(PDFName.of('Outlines'), PDFDict)
    const site = root.lookup(PDFName.of('First'), PDFDict)
    site.set(
      PDFName.of('A'),
      doc.context.obj({ S: 'URI', URI: PDFString.of('https://example.com') }),
    )
    const a = site.lookup(PDFName.of('Next'), PDFDict)
    a.set(PDFName.of('Dest'), doc.context.obj([doc.getPage(0).ref, 'XYZ', 7, 222, 3]))
    return new File([(await doc.save()) as BlobPart], 'book.pdf', { type: 'application/pdf' })
  }

  it('writes what was edited, in any language, and keeps links and exact spots', async () => {
    const file = await fixture()
    let list = toRows((await readBookmarks(file)).tree)
    const id = (title: string) => list.find((r) => r.title === title)!.id
    list = editRow(list, id('A'), { title: 'अध्याय १' })
    list = editRow(list, id('B'), { title: '第二章 🎉', page: '6' })
    list = moveRow(list, id('C'), 'up')
    list = moveRow(list, id('Site'), 'down')
    const out = await saveBookmarks(file, list)

    const pdf = await getDocument({ data: new Uint8Array(await out.file.arrayBuffer()) }).promise
    const outline = await pdf.getOutline()
    expect(outline.map((o) => o.title)).toEqual(['अध्याय १', 'Site', 'C', '第二章 🎉'])
    expect(outline[0].items.map((o) => o.title)).toEqual(['A1', 'A2'])
    expect((outline[0].dest as unknown[]).slice(2)).toEqual([7, 222, 3])
    expect(outline[1].url).toBe('https://example.com/')
    const target = (outline[3].dest as { num: number; gen: number }[])[0]
    expect(await pdf.getPageIndex(target)).toBe(5)
    await pdf.loadingTask.destroy()
  })

  it('can remove them all, and will not save a bad row', async () => {
    const file = await fixture()
    expect((await readBookmarks((await saveBookmarks(file, [])).file)).tree).toEqual([])
    const bad = addRow([], { title: 'Far', page: '99' }).rows
    await expect(saveBookmarks(file, bad)).rejects.toThrow('Pages go from 1 to 6')
  })
})
