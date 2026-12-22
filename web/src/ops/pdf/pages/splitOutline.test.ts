import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { writeOutline, type OutlineNode } from '../core/outline'
import {
  clipOutline,
  planSections,
  readBookmarks,
  safeFileName,
  sectionNames,
  splitByOutline,
} from './splitOutline'

const node = (title: string, page: number | null, children: OutlineNode[] = []): OutlineNode => ({
  title,
  page,
  children,
})
const brief = (sections: ReturnType<typeof planSections>) =>
  sections.map((s) => `${s.title} ${s.start}-${s.end}`)

const TREE = [
  node('One', 2, [node('One A', 2), node('One B', 4, [node('Deep', 5)])]),
  node('Two', 6, [node('Two A', 7)]),
]

describe('planning sections', () => {
  it('cuts at the outer bookmarks and keeps the pages before the first', () => {
    expect(brief(planSections(TREE, 10, 1))).toEqual(['Front matter 0-1', 'One 2-5', 'Two 6-9'])
  })

  it('cuts at the second level too, sharing a file where starts coincide', () => {
    expect(brief(planSections(TREE, 10, 2))).toEqual([
      'Front matter 0-1',
      'One + One A 2-3',
      'One B 4-5',
      'Two 6-6',
      'Two A 7-9',
    ])
    const crowded = [node('A', 0), node('B', 0), node('C', 0)]
    expect(brief(planSections(crowded, 3, 1))).toEqual(['A + 2 more 0-2'])
  })

  it('puts bookmarks in page order and starts a bare heading at its first child', () => {
    const tree = [node('Late', 5), node('Part', null, [node('Inside', 1)]), node('Web', null)]
    expect(brief(planSections(tree, 8, 1))).toEqual(['Front matter 0-0', 'Part 1-4', 'Late 5-7'])
  })

  it('covers every page exactly once', () => {
    for (const level of [1, 2] as const) {
      const pages = planSections(TREE, 10, level).flatMap((s) =>
        Array.from({ length: s.end - s.start + 1 }, (_, i) => s.start + i),
      )
      expect(pages).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    }
  })

  it('has nothing to offer without a bookmark that opens a page', () => {
    expect(planSections([node('Web', null)], 4, 1)).toEqual([])
  })

  it('makes names every system accepts, all different', () => {
    const names = sectionNames(
      ['Intro: "a/b"?', 'Intro: "a/b"?', '...', 'अध्याय १', 'x'.repeat(300)].map((title, i) => ({
        title,
        start: i,
        end: i,
      })),
    )
    expect(names.slice(0, 4)).toEqual([
      '01 Intro- -a-b--.pdf',
      '02 Intro- -a-b--.pdf',
      '03 Untitled.pdf',
      '04 अध्याय १.pdf',
    ])
    expect(names[4].length).toBeLessThan(100)
    expect(safeFileName('CON.txt', 'x')).toBe('_CON.txt')
    expect(safeFileName('invoice\u202Efdp.exe', 'x')).toBe('invoicefdp.exe')
    expect(safeFileName(`${'long '.repeat(40)}.docx`, 'x')).toMatch(/\.docx$/)
  })

  it('renumbers the bookmarks inside a section', () => {
    expect(clipOutline(TREE, { title: '', start: 4, end: 6 })).toMatchObject([
      { title: 'One B', page: 0, children: [{ title: 'Deep', page: 1 }] },
      { title: 'Two', page: 2, children: [] },
    ])
  })
})

describe('splitting at bookmarks', () => {
  /** Ten pages that say which they are; page 1 links to pages 2 and 7. */
  async function fixture(tree = TREE) {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    for (let i = 0; i < 10; i++) {
      doc.addPage([300, 400]).drawText(`Marker ${i + 1}`, { x: 20, y: 200, font })
    }
    const pages = doc.getPages()
    const link = (from: number, entries: Record<string, unknown>) => {
      const dict = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [0, 0, 50, 50],
        P: pages[from].ref,
        ...(entries as object),
      })
      const list = pages[from].node.lookup(PDFName.of('Annots'))
      if (list instanceof PDFArray) list.push(doc.context.register(dict))
      else pages[from].node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(dict)]))
    }
    link(0, { Dest: [pages[1].ref, 'XYZ', 5, 111, 2] })
    link(0, { A: { S: 'GoTo', D: [pages[6].ref, 'Fit'] } })
    link(0, { A: { S: 'URI', URI: PDFString.of('https://example.com/') } })
    await writeOutline(doc, tree)
    return new File([(await doc.save()) as BlobPart], 'book.pdf', { type: 'application/pdf' })
  }
  const open = async (file: File) =>
    getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise

  it('writes one file per section with its own pages and bookmarks', async () => {
    const out = await splitByOutline(await fixture(), 1)
    expect(out.map((o) => o.file.name)).toEqual(['01 Front matter.pdf', '02 One.pdf', '03 Two.pdf'])
    const texts: string[][] = []
    for (const { file } of out) {
      const pdf = await open(file)
      const list: string[] = []
      for (let i = 1; i <= pdf.numPages; i++) {
        const { items } = await (await pdf.getPage(i)).getTextContent()
        list.push(items.map((t) => ('str' in t ? t.str : '')).join(''))
      }
      texts.push(list)
      await pdf.loadingTask.destroy()
    }
    expect(texts.flat()).toEqual(Array.from({ length: 10 }, (_, i) => `Marker ${i + 1}`))
    expect(texts.map((t) => t.length)).toEqual([2, 4, 4])

    const pdf = await open(out[1].file)
    const [one] = await pdf.getOutline()
    expect(one.title).toBe('One')
    expect(one.items.map((o) => o.title)).toEqual(['One A', 'One B'])
    const target = (one.items[1].items[0].dest as { num: number; gen: number }[])[0]
    expect(await pdf.getPageIndex(target)).toBe(3)
    await pdf.loadingTask.destroy()
  })

  it('keeps links that still have a target and carries no page along unseen', async () => {
    const [front] = await splitByOutline(await fixture(), 1)
    const pdf = await open(front.file)
    const links = await (await pdf.getPage(1)).getAnnotations()
    expect(links).toHaveLength(2)
    expect(links[0].dest.slice(1)).toEqual([{ name: 'XYZ' }, 5, 111, 2])
    expect(await pdf.getPageIndex(links[0].dest[0])).toBe(1)
    expect(links[1].url).toBe('https://example.com/')
    await pdf.loadingTask.destroy()

    const doc = await PDFDocument.load(await front.file.arrayBuffer())
    const pages = doc.context
      .enumerateIndirectObjects()
      .filter(([, o]) => o instanceof PDFDict && o.get(PDFName.of('Type')) === PDFName.of('Page'))
    expect(pages).toHaveLength(2)
  })

  it('points to Split when there is nothing to go by', async () => {
    await expect(splitByOutline(await fixture([]), 1)).rejects.toThrow(/no bookmarks. Use Split/)
    await expect(splitByOutline(await fixture([node('W', null)]), 1)).rejects.toThrow(/Use Split/)
    expect(await readBookmarks(await fixture([]))).toEqual({ pages: 10, tree: [] })
  })

  it('names a file it cannot read', async () => {
    await expect(readBookmarks(new File(['nope'], 'bad.pdf'))).rejects.toThrow('bad.pdf')
  })
})
