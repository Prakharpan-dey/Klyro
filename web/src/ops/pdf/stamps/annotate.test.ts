import { degrees, PDFDocument } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { annotatePdf, fractionToBox } from './annotate'
import { pageFrame } from '../core/margins'
import { pdfLib } from '../core/load'

describe('a box drawn on the preview', () => {
  it.each([0, 90, 180, 270])('lands where it was drawn on a page turned %i°', async (turn) => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 560])
    page.setCropBox(40, 100, 320, 420)
    page.setRotation(degrees(turn))
    const drawn = { x: 0.3, y: 0.2, w: 0.2, h: 0.1 }
    const box = fractionToBox(drawn, pageFrame(await pdfLib(), page.node))

    // pdf.js is the judge: it is what drew the preview
    const pdf = await getDocument({ data: await doc.save() }).promise
    const view = (await pdf.getPage(1)).getViewport({ scale: 1 })
    const [x0, y0] = view.convertToViewportPoint(box.x, box.y)
    const [x1, y1] = view.convertToViewportPoint(box.x + box.width, box.y + box.height)
    expect(Math.min(x0, x1) / view.width).toBeCloseTo(drawn.x)
    expect(Math.min(y0, y1) / view.height).toBeCloseTo(drawn.y)
    expect(Math.abs(x1 - x0) / view.width).toBeCloseTo(drawn.w)
    expect(Math.abs(y1 - y0) / view.height).toBeCloseTo(drawn.h)
    await pdf.loadingTask.destroy()
  })
})

describe('a note', () => {
  it.each([0, 90, 180, 270])('reads upright in its corner on a page turned %i°', async (turn) => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 560])
    page.setCropBox(40, 100, 320, 420)
    page.setRotation(degrees(turn))
    const file = new File([(await doc.save()) as BlobPart], 'a.pdf')
    const out = await annotatePdf(file, {
      highlights: [],
      colour: 'yellow',
      note: 'Checked',
      noteAnchor: 'top-right',
      notePages: [0],
      noteSize: 10,
    })
    const pdf = await getDocument({ data: await out.file.arrayBuffer() }).promise
    const seen = await pdf.getPage(1)
    const view = seen.getViewport({ scale: 1 })
    const [item] = (await seen.getTextContent()).items
    if (!('str' in item)) throw new Error('no text')
    const [a, b, , , x, y] = item.transform as number[]
    const start = view.convertToViewportPoint(x, y)
    const onward = view.convertToViewportPoint(x + a, y + b)
    expect(item.str).toBe('Checked')
    // left to right and level, near the top right corner as the reader sees it
    expect(onward[0] - start[0]).toBeCloseTo(10)
    expect(onward[1] - start[1]).toBeCloseTo(0)
    expect(start[0] + item.width).toBeGreaterThan(view.width - 50)
    expect(start[0] + item.width).toBeLessThan(view.width - 34)
    expect(start[1]).toBeGreaterThan(34)
    expect(start[1]).toBeLessThan(56)
    await pdf.loadingTask.destroy()
  })
})
