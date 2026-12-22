import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import {
  addMargins,
  marginLayout,
  marginProblem,
  readPageSizes,
  type MarginParams,
} from './margins'
import { MM_PER_PT, mmToPt } from './stamp'

const NONE = { top: 0, right: 0, bottom: 0, left: 0, binding: 0 }
/** millimetres that come to a round number of points */
const pt = (points: number) => points * MM_PER_PT

interface Spec {
  rotate?: number
  crop?: [number, number, number, number]
  unit?: number
}

/** Each page has a word at 60,80 with a link exactly over it. */
async function makePdf(specs: Spec[]): Promise<File> {
  const doc = await PDFDocument.create()
  specs.forEach(({ rotate = 0, crop, unit }, i) => {
    const page = doc.addPage([300, 400])
    page.drawText(`Word${i + 1}`, { x: 60, y: 80, size: 20 })
    if (rotate) page.setRotation(degrees(rotate))
    if (crop) page.setCropBox(...crop)
    if (unit) page.node.set(PDFName.of('UserUnit'), PDFNumber.of(unit))
    const link = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [60, 80, 120, 100],
      QuadPoints: [60, 100, 120, 100, 60, 80, 120, 80],
      Dest: [page.ref, 'XYZ', 60, 100, null],
    })
    page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]))
  })
  return new File([(await doc.save()) as BlobPart], 'source.pdf', { type: 'application/pdf' })
}

/** Where each page's word sits, as the reader sees it: from the top left. */
async function seen(file: File) {
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const view = page.getViewport({ scale: 1 })
    const { items } = await page.getTextContent()
    const word = items.find((item) => 'str' in item && item.str.startsWith('Word'))
    if (!word || !('transform' in word)) throw new Error('no text')
    const place = (x: number, y: number) => {
      const [a, b, c, d, e, f] = view.transform
      return [a * x + c * y + e, b * x + d * y + f]
    }
    const links = await page.getAnnotations()
    out.push({
      width: view.width,
      height: view.height,
      word: place(word.transform[4], word.transform[5]),
      link: place(links[0].rect[0], links[0].rect[1]),
      text: word.str,
    })
  }
  await doc.loadingTask.destroy()
  return out
}

const near = (actual: number[], expected: number[]) =>
  actual.forEach((n, i) => expect(n).toBeCloseTo(expected[i], 1))

const SPECS: Spec[] = [
  {},
  { rotate: 90 },
  { rotate: 180 },
  { rotate: 270 },
  { crop: [30, 40, 200, 300] },
  { rotate: 90, crop: [30, 40, 200, 300] },
  { rotate: -90, crop: [30, 40, 200, 300] },
  { unit: 2 },
]

describe('addMargins', () => {
  it.each(['grow', 'shrink'] as const)(
    'puts the page where the preview shows it, whichever way up: %s',
    async (mode) => {
      const file = await makePdf(SPECS)
      const params: MarginParams = {
        ...NONE,
        mode,
        top: pt(10),
        right: pt(20),
        bottom: pt(30),
        left: pt(40),
        binding: pt(15),
      }
      const before = await seen(file)
      const after = await seen((await addMargins(file, params)).file)
      after.forEach((page, i) => {
        const was = before[i]
        const layout = marginLayout(was, params, i)
        near([page.width, page.height], [layout.width, layout.height])
        const expected = ([x, y]: number[]) => [
          (layout.page.x + (x / was.width) * layout.page.w) * layout.width,
          (layout.page.y + (y / was.height) * layout.page.h) * layout.height,
        ]
        near(page.word, expected(was.word))
        near(page.link, expected(was.link))
        expect(page.text).toBe(`Word${i + 1}`)
      })
    },
  )

  it('adds each side where the reader sees it on a turned page', async () => {
    const file = await makePdf([{ rotate: 90 }])
    const [was] = await seen(file)
    const out = await addMargins(file, { ...NONE, mode: 'grow', top: pt(50) })
    const [now] = await seen(out.file)
    near([now.width, now.height], [400, 350])
    near(now.word, [was.word[0], was.word[1] + 50])
  })

  it('mirrors the binding edge on odd and even pages', async () => {
    const file = await makePdf([{}, {}])
    const out = await addMargins(file, { ...NONE, mode: 'grow', binding: pt(30) })
    const [odd, even] = await seen(out.file)
    near(odd.word, [90, 320])
    near(even.word, [60, 320])
    expect(even.width).toBeCloseTo(330)
  })

  it('moves destinations with content that shrinks', async () => {
    const file = await makePdf([{}])
    const out = await addMargins(file, { ...NONE, mode: 'shrink', left: pt(150) })
    const doc = await PDFDocument.load(await out.file.arrayBuffer())
    const link = doc.getPage(0).node.Annots()!.lookup(0, PDFDict)
    const dest = link.lookup(PDFName.of('Dest'), PDFArray)
    // half size, centred down the page
    expect(dest.lookup(2, PDFNumber).asNumber()).toBeCloseTo(150 + 30)
    expect(dest.lookup(3, PDFNumber).asNumber()).toBeCloseTo(100 + 50)
  })

  it('moves form fields and scales the text typed into them', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 400])
    const field = doc.getForm().createTextField('name')
    field.addToPage(page, { x: 100, y: 100, width: 100, height: 40 })
    field.setFontSize(16)
    const file = new File([(await doc.save()) as BlobPart], 'form.pdf')
    const out = await addMargins(file, { ...NONE, mode: 'shrink', left: pt(150) })
    const saved = await PDFDocument.load(await out.file.arrayBuffer())
    const [widget] = saved.getForm().getTextField('name').acroField.getWidgets()
    const rect = widget.getRectangle()
    expect(rect.x).toBeCloseTo(200, 0)
    // pdf-lib makes room for a 1 pt border, hence the half
    expect(rect.width).toBeCloseTo(50.5, 1)
    expect(widget.dict.lookup(PDFName.of('DA'), PDFString).asString()).toContain('8 Tf')
  })

  it('moves pattern fills with the content', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([300, 400])
    page.drawText('Word', { x: 10, y: 10 })
    const pattern = doc.context.register(
      doc.context.stream('0 0 5 5 re f', {
        PatternType: 1,
        PaintType: 1,
        TilingType: 1,
        BBox: [0, 0, 10, 10],
        XStep: 10,
        YStep: 10,
        Resources: {},
        Matrix: [1, 0, 0, 1, 20, 40],
      }),
    )
    page.node.Resources()!.set(PDFName.of('Pattern'), doc.context.obj({ P1: pattern }))
    const file = new File([(await doc.save()) as BlobPart], 'pattern.pdf')
    const out = await addMargins(file, { ...NONE, mode: 'shrink', left: pt(150) })
    const saved = await PDFDocument.load(await out.file.arrayBuffer())
    const moved = saved
      .getPage(0)
      .node.Resources()!
      .lookup(PDFName.of('Pattern'), PDFDict)
      .lookup(PDFName.of('P1')) as unknown as { dict: PDFDict }
    const matrix = moved.dict.lookup(PDFName.of('Matrix'), PDFArray)
    const values = matrix.asArray().map((n) => (n as PDFNumber).asNumber())
    near(values, [0.5, 0, 0, 0.5, 160, 120])
  })

  it('refuses margins with no room left, and damaged or impossible input', async () => {
    const file = await makePdf([{}])
    const params: MarginParams = { ...NONE, mode: 'shrink', left: pt(200), right: pt(95) }
    const [size] = await readPageSizes(file)
    expect(marginProblem(size, params, 0)).toContain('page 1')
    await expect(addMargins(file, params)).rejects.toThrow('no room')
    await expect(addMargins(file, { ...params, left: -1 })).rejects.toThrow('0 mm or more')
    await expect(addMargins(file, { ...NONE, mode: 'grow', left: 5080 })).rejects.toThrow(
      'larger than',
    )
    await expect(addMargins(new File(['nope'], 'bad.pdf'), params)).rejects.toThrow('bad.pdf')
    expect(mmToPt(pt(10))).toBeCloseTo(10)
  })
})
