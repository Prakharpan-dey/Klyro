import { degrees, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { boxOn, logoPixels, placeLogo, spotAt, spotOf } from './place'

// a 2x1 PNG with one see-through pixel
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADUlEQVR4nGP4z8AARgAO+gL+9R5MqQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
).buffer as ArrayBuffer

const all = (count: number) => Array.from({ length: count }, (_, i) => i)

describe('spots', () => {
  const portrait = { width: 400, height: 600 }
  const landscape = { width: 800, height: 300 }

  it('keep the shape of the logo on a page of any shape', () => {
    for (const page of [portrait, landscape]) {
      const box = boxOn(page, spotAt('bottom-right', 0.2), 2)
      expect((box.w * page.width) / (box.h * page.height)).toBeCloseTo(2)
      expect(box.x + box.w).toBeGreaterThan(0.95)
      expect(box.y + box.h).toBeGreaterThan(0.95)
    }
  })

  it('hold a tall logo to the page', () => {
    const box = boxOn(landscape, { x: 0.5, y: 0.5, w: 0.9 }, 0.5)
    expect(box.h).toBeCloseTo(1)
    expect((box.w * 800) / (box.h * 300)).toBeCloseTo(0.5)
  })

  it('come back the same from a box that was dragged', () => {
    const box = { x: 0.31, y: 0.62, w: 0.25, h: (0.25 * 400) / 2 / 600 }
    const again = boxOn(portrait, spotOf(box), 2)
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(again[key]).toBeCloseTo(box[key])
  })

  it('ask for no more pixels than print can show', () => {
    expect(logoPixels({ x: 0, y: 0, w: 0.2 }, 2)).toBe(496)
    expect(logoPixels({ x: 0, y: 0, w: 1 }, 1)).toBe(1600)
  })
})

describe('placeLogo', () => {
  it.each([0, 90, 180, 270])(
    'lands upright in the corner of a cropped page rotated by %s',
    async (turn) => {
      const doc = await PDFDocument.create()
      const page = doc.addPage([400, 600])
      page.setCropBox(20, 30, 300, 500)
      page.setRotation(degrees(turn))
      const file = new File([(await doc.save()) as BlobPart], 'a.pdf')
      const spot = spotAt('top-right', 0.25)
      const out = await placeLogo(file, { png: PNG, aspect: 2, spot, opacity: 1, pagesFor: all })

      const read = await getDocument({ data: new Uint8Array(await out.file.arrayBuffer()) }).promise
      const shown = await read.getPage(1)
      const viewport = shown.getViewport({ scale: 1 })
      const { fnArray, argsArray } = await shown.getOperatorList()
      const image = fnArray.findIndex(
        (fn) => fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject,
      )
      const moves = (argsArray as number[][]).filter(
        (_, i) => i < image && fnArray[i] === OPS.transform,
      )
      const seen = (x: number, y: number) => {
        const [ux, uy] = moves.reduceRight(
          ([px, py], [a, b, c, d, e, f]) => [a * px + c * py + e, b * px + d * py + f],
          [x, y],
        )
        return viewport.convertToViewportPoint(ux, uy)
      }
      const want = boxOn(viewport, spot, 2)
      const [left, top] = seen(0, 1)
      const [right, bottom] = seen(1, 0)
      expect(left).toBeCloseTo(want.x * viewport.width, 1)
      expect(top).toBeCloseTo(want.y * viewport.height, 1)
      expect(right - left).toBeCloseTo(want.w * viewport.width, 1)
      expect(bottom - top).toBeCloseTo(want.h * viewport.height, 1)
      await read.loadingTask.destroy()
    },
  )

  it('keeps transparency and stamps only the pages asked for', async () => {
    const doc = await PDFDocument.create()
    for (let i = 0; i < 3; i++) doc.addPage([400, 600])
    const file = new File([(await doc.save()) as BlobPart], 'a.pdf')
    const base = { png: PNG, aspect: 2, spot: spotAt('center', 0.5), opacity: 0.3 }
    const out = await placeLogo(file, { ...base, pagesFor: (n) => all(n).slice(1) })
    expect(out.note).toBe('2 of 3 pp')
    const saved = await PDFDocument.load(await out.file.arrayBuffer())
    const masks = saved.context
      .enumerateIndirectObjects()
      .filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of('SMask')))
    expect(masks).toHaveLength(1)
    await expect(placeLogo(file, { ...base, pagesFor: () => [8] })).rejects.toThrow(
      /it has 3 pages/,
    )
  })
})
