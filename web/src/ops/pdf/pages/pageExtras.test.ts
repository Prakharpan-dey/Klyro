import { degrees, PDFDict, PDFDocument, PDFName, type PDFPage } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { keepGoodLists } from '@/ops/batch'
import { alternateMix } from './arrange'
import { MAX_SIDE, type Size } from '../core/margins'
import {
  duplicateOrder,
  duplicatePages,
  joinIntoOnePage,
  planSinglePage,
  splitOddEven,
} from './pageExtras'
import { MM_PER_PT } from '../core/stamp'

const pt = (points: number) => points * MM_PER_PT

async function toFile(doc: PDFDocument, name = 'source.pdf') {
  return new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' })
}

async function makePdf(count: number, each?: (page: PDFPage, i: number, doc: PDFDocument) => void) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < count; i++) {
    const page = doc.addPage([300, 400])
    page.drawText(`Page${i + 1}`, { x: 60, y: 80, size: 20 })
    each?.(page, i, doc)
  }
  return doc
}

/** Text with its place from the top left, and links with where they lead. */
async function read(file: File) {
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const view = page.getViewport({ scale: 1 })
    const [a, b, c, d, e, f] = view.transform
    const place = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f]
    const { items } = await page.getTextContent()
    out.push({
      width: view.width,
      height: view.height,
      words: items.flatMap((item) =>
        'str' in item && item.str.trim()
          ? [{ text: item.str, at: place(item.transform[4], item.transform[5]) }]
          : [],
      ),
      links: await page.getAnnotations(),
    })
  }
  await doc.loadingTask.destroy()
  return out
}
const texts = async (file: File) => (await read(file)).map((p) => p.words.map((w) => w.text).join())

const near = (actual: number[], expected: number[]) =>
  actual.forEach((n, i) => expect(n).toBeCloseTo(expected[i], 1))

function linkTo(doc: PDFDocument, from: PDFPage, target: unknown) {
  const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 80, 120, 100] })
  link.set(PDFName.of('Dest'), doc.context.obj(target as never))
  from.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]))
}

describe('splitOddEven', () => {
  it.each([5, 6])('gives back the original when interleaved: %i pages', async (count) => {
    const file = await toFile(await makePdf(count))
    const [odd, even] = await splitOddEven(file, 'both')
    expect([odd.file.name, even.file.name]).toEqual(['source-odd.pdf', 'source-even.pdf'])
    const mixed = await alternateMix([odd.file, even.file], { reverseSecond: false, step: 1 })
    expect(await texts(mixed.file)).toEqual(await texts(file))
  })

  it('writes only the half asked for', async () => {
    const file = await toFile(await makePdf(4))
    const out = await splitOddEven(file, 'even')
    expect(out).toHaveLength(1)
    expect(await texts(out[0].file)).toEqual(['Page2', 'Page4'])
  })

  it('warns about a one-page PDF instead of writing an empty one', async () => {
    const file = await toFile(await makePdf(1))
    const both = await splitOddEven(file, 'both')
    expect(both).toHaveLength(1)
    expect(both[0].warning).toContain('no file of even pages')
    await expect(splitOddEven(file, 'even')).rejects.toThrow('no even pages')
  })

  it('keeps links that still lead somewhere and drops the rest', async () => {
    const doc = await makePdf(4)
    const pages = doc.getPages()
    linkTo(doc, pages[0], [pages[2].ref, 'XYZ', 0, 400, null])
    linkTo(doc, pages[2], [pages[1].ref, 'Fit'])
    const [odd] = await splitOddEven(await toFile(doc), 'odd')
    const saved = await PDFDocument.load(await odd.file.arrayBuffer())
    const [first, second] = saved.getPages()
    const dest = first.node.Annots()!.lookup(0, PDFDict).lookup(PDFName.of('Dest'))
    expect(String(dest)).toContain(second.ref.toString())
    expect(second.node.Annots()!.size()).toBe(0)
  })

  it('keeps form fields fillable, without the ones left behind', async () => {
    const doc = await makePdf(2)
    const form = doc.getForm()
    form.getFields()
    doc.getPages().forEach((page, i) => {
      const field = form.createTextField(`f${i + 1}`)
      field.setText('answer')
      field.addToPage(page, { x: 10, y: 10, width: 80, height: 20 })
    })
    const [, even] = await splitOddEven(await toFile(doc), 'both')
    const saved = await PDFDocument.load(await even.file.arrayBuffer())
    expect(
      saved
        .getForm()
        .getFields()
        .map((f) => f.getName()),
    ).toEqual(['f2'])
    expect(saved.getForm().getTextField('f2').getText()).toBe('answer')
  })

  it('names the bad file in a batch and keeps the good ones', async () => {
    const files = [await toFile(await makePdf(2), 'good.pdf'), new File(['x'], 'bad.pdf')]
    const settled = await Promise.allSettled(files.map((f) => splitOddEven(f, 'both')))
    const out = keepGoodLists(files, settled)
    expect(out.map((o) => o.file.name)).toEqual(['good-odd.pdf', 'good-even.pdf'])
    expect(out[0].warning).toContain('bad.pdf')
  })
})

describe('duplicateOrder', () => {
  it.each([
    [{ copies: 2, order: 'each' as const }, [0, 0, 1, 1, 2, 2]],
    [{ copies: 2, order: 'set' as const }, [0, 1, 2, 0, 1, 2]],
    [{ pages: [1], copies: 3, order: 'each' as const }, [0, 1, 1, 1, 2]],
    [{ pages: [0, 1], copies: 2, order: 'set' as const }, [0, 1, 0, 1, 2]],
  ])('%o', (params, expected) => {
    expect(duplicateOrder(3, params)).toEqual(expected)
  })
})

describe('duplicatePages', () => {
  it('writes the pages in that order', async () => {
    const file = await toFile(await makePdf(3))
    const out = await duplicatePages(file, { pages: [0, 2], copies: 2, order: 'each' })
    expect(await texts(out.file)).toEqual(['Page1', 'Page1', 'Page2', 'Page3', 'Page3'])
    expect(out.note).toBe('3 → 5 pp')
  })

  it('stores the content once however many copies there are', async () => {
    const doc = await makePdf(2)
    const bulk = new Uint8Array(200_000).map((_, i) => (i * i * 31 + (i >> 3)) % 251)
    for (const page of doc.getPages()) {
      const image = doc.context.stream(bulk, { Type: 'XObject', Subtype: 'Image', Width: 1 })
      page.node.setXObject(PDFName.of('Im'), doc.context.register(image))
    }
    const file = await toFile(doc)
    const out = await duplicatePages(file, { copies: 20, order: 'set' })
    expect(out.file.size).toBeLessThan(file.size * 1.05)
    expect(await texts(out.file)).toHaveLength(40)
  })

  it('keeps a turn inherited from the page tree', async () => {
    const doc = await makePdf(2)
    doc.catalog.Pages().set(PDFName.of('Rotate'), doc.context.obj(90))
    const out = await duplicatePages(await toFile(doc), { copies: 2, order: 'each' })
    expect((await read(out.file)).map((p) => p.width)).toEqual([400, 400, 400, 400])
  })

  it('gives a copied form field a box on each copy, sharing one answer', async () => {
    const doc = await makePdf(1)
    const field = doc.getForm().createTextField('name')
    field.addToPage(doc.getPage(0), { x: 10, y: 10, width: 80, height: 20 })
    const out = await duplicatePages(await toFile(doc), { copies: 3, order: 'each' })
    const saved = await PDFDocument.load(await out.file.arrayBuffer())
    const fields = saved.getForm().getFields()
    expect(fields.map((f) => f.getName())).toEqual(['name'])
    expect(fields[0].acroField.getWidgets()).toHaveLength(3)
    saved.getForm().getTextField('name').setText('Asha')
    const pages = await read(await toFile(saved))
    expect(pages.map((p) => p.links[0].fieldValue)).toEqual(['Asha', 'Asha', 'Asha'])
  })

  it('refuses too many pages and too few copies', async () => {
    const file = await toFile(await makePdf(3))
    await expect(duplicatePages(file, { copies: 1, order: 'each' })).rejects.toThrow('2 copies')
    await expect(duplicatePages(file, { copies: 2000, order: 'each' })).rejects.toThrow('6,000')
  })
})

describe('planSinglePage', () => {
  const a4: Size = { width: 595, height: 842 }
  it('shrinks a little to stay on one page', () => {
    const plan = planSinglePage(Array<Size>(20).fill(a4), { gapMm: 5, widths: 'fit' })
    expect(plan.sheets).toHaveLength(1)
    expect(plan.scale).toBeGreaterThan(0.8)
    expect(plan.sheets[0].height).toBeLessThanOrEqual(MAX_SIDE)
    expect(plan.sheets[0].height).toBeGreaterThan(MAX_SIDE - 1)
  })
  it('makes several long pages rather than unreadable ones', () => {
    const plan = planSinglePage(Array<Size>(100).fill(a4), { gapMm: 0, widths: 'fit' })
    expect(plan.scale).toBe(1)
    expect(plan.sheets.map((s) => s.items.length)).toEqual([17, 17, 17, 17, 17, 15])
    for (const s of plan.sheets) expect(s.height).toBeLessThanOrEqual(MAX_SIDE)
  })
  it('keeps every side within the limit for odd shapes', () => {
    const sizes = [
      { width: 20, height: 9000 },
      { width: 2000, height: 500 },
      { width: 100, height: 14_400 },
    ]
    for (const widths of ['fit', 'left', 'right'] as const) {
      const { sheets } = planSinglePage(sizes, { gapMm: 3, widths })
      expect(sheets.flatMap((s) => s.items.map((i) => i.page))).toEqual([0, 1, 2])
      for (const s of sheets) {
        expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(MAX_SIDE)
        for (const i of s.items) expect(i.x).toBeGreaterThanOrEqual(-0.001)
      }
    }
  })
})

describe('joinIntoOnePage', () => {
  it('stacks upright, turned and cropped pages where they belong', async () => {
    const turns = [0, 90, 180, 270, 90]
    const doc = await makePdf(5, (page, i) => {
      page.setRotation(degrees(turns[i]))
      if (i === 4) page.setCropBox(30, 40, 200, 300)
    })
    const file = await toFile(doc)
    const before = await read(file)
    const out = await joinIntoOnePage(file, { gapMm: pt(10), widths: 'left' })
    const [long, ...rest] = await read(out.file)
    expect(rest).toHaveLength(0)
    near([long.width, long.height], [400, 400 + 300 + 400 + 300 + 200 + 40])
    let top = 0
    before.forEach((page, i) => {
      expect(long.words[i].text).toBe(`Page${i + 1}`)
      near(long.words[i].at, [page.words[0].at[0], page.words[0].at[1] + top])
      top += page.height + 10
    })
  })

  it('widens narrow pages to match when asked', async () => {
    const doc = await makePdf(2)
    doc.getPage(0).setSize(600, 100)
    const out = await joinIntoOnePage(await toFile(doc), { gapMm: 0, widths: 'fit' })
    const [long] = await read(out.file)
    near([long.width, long.height], [600, 900])
    near(long.words[1].at, [120, 740])
  })

  it('moves links with their page, and points them at the new place', async () => {
    const doc = await makePdf(3)
    const pages = doc.getPages()
    linkTo(doc, pages[1], [pages[2].ref, 'XYZ', null, 350, null])
    const out = await joinIntoOnePage(await toFile(doc), { gapMm: 0, widths: 'fit' })
    const [long] = await read(out.file)
    near(long.links[0].rect, [60, 480, 120, 500])
    expect(long.links[0].dest[3]).toBeCloseTo(350)
    const saved = await PDFDocument.load(await out.file.arrayBuffer())
    expect(String(long.links[0].dest[0].num)).toBe(String(saved.getPage(0).ref.objectNumber))
  })

  it('draws filled fields into the page and says so', async () => {
    const doc = await makePdf(2)
    const field = doc.getForm().createTextField('name')
    field.setText('Asha')
    field.addToPage(doc.getPage(1), { x: 10, y: 200, width: 80, height: 20 })
    const out = await joinIntoOnePage(await toFile(doc), { gapMm: 0, widths: 'fit' })
    const [long] = await read(out.file)
    expect(long.words.map((w) => w.text)).toContain('Asha')
    expect(long.links).toHaveLength(0)
    expect(out.warning).toContain('cannot be edited')
  })

  it('copes with blank pages and several content streams', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([300, 400])
    const page = doc.addPage([300, 400])
    page.drawText('One', { x: 10, y: 10 })
    const again = await PDFDocument.load(await doc.save())
    again.getPage(1).drawText('Two', { x: 10, y: 50 })
    const out = await joinIntoOnePage(await toFile(again), { gapMm: 0, widths: 'fit' })
    const [long] = await read(out.file)
    expect(long.words.map((w) => w.text).sort()).toEqual(['One', 'Two'])
  })
})
