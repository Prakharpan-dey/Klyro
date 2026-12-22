import { degrees, PDFDocument, PDFName, StandardFonts } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { createRaster, rotateArbitrary } from '@/ops/image/engine/pixels'
import { pageView } from '../stamps/background'
import { detectSkew, needsTurn, replaceWithPicture, straightenPdf, toGrey } from './deskew'

/** The same numbers every run, so a pass is not luck. */
function randomiser(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}

/** A page of words made of letter-sized strokes, tilted clockwise by `tilt`. */
function textPage(tilt: number, options: { lines?: number; noise?: number } = {}) {
  const { lines = 40, noise = 0 } = options
  const random = randomiser(7)
  const page = createRaster(850, 1100, [255, 255, 255, 255])
  const dot = (x: number, y: number, v: number) => {
    const i = (y * page.width + x) * 4
    page.data[i] = page.data[i + 1] = page.data[i + 2] = v
  }
  for (let line = 0; line < lines; line++) {
    const top = 100 + line * 22
    const end = 90 + 670 * (line % 6 === 5 ? 0.4 : 0.85 + random() * 0.15)
    for (let x = 90; x < end; x += 7) {
      if (random() < 0.17) continue
      const rise = random() < 0.2 ? 4 : 0
      for (let y = top - rise; y < top + 8; y++) {
        dot(x, y, 30)
        dot(x + 1, y, 60)
        if (y === top || y === top + 7) for (let k = 2; k < 5; k++) dot(x + k, y, 40)
      }
    }
  }
  const turned = rotateArbitrary(page, { degrees: tilt, background: '#ffffff' })
  const grey = toGrey(turned.data as Uint8ClampedArray, turned.width, turned.height)
  if (noise) {
    for (let i = 0; i < grey.data.length; i++) grey.data[i] -= Math.floor(random() * noise)
  }
  return grey
}

describe('detectSkew', () => {
  it.each([-9, -5.5, -2.3, -0.7, -0.2, 0, 0.4, 1.1, 3.65, 7.2, 9])(
    'levels text tilted by %s degrees to within 0.3',
    (tilt) => {
      const { turn, sure } = detectSkew(textPage(tilt))
      expect(sure).toBe(true)
      expect(Math.abs(turn + tilt)).toBeLessThan(0.3)
    },
  )

  it('does not touch a page that is already level', () => {
    expect(needsTurn(detectSkew(textPage(0)).turn)).toBe(false)
  })

  it('copes with grainy grey paper and with only a few lines', () => {
    expect(Math.abs(detectSkew(textPage(2.5, { noise: 40 })).turn + 2.5)).toBeLessThan(0.3)
    expect(Math.abs(detectSkew(textPage(-1.8, { lines: 8 })).turn - 1.8)).toBeLessThan(0.3)
  })

  it('finds nothing on a blank page', () => {
    const blank = { data: new Uint8Array(600 * 800).fill(255), width: 600, height: 800 }
    expect(detectSkew(blank)).toEqual({ turn: 0, sure: false })
  })

  it('does not take grain, blobs or a lone horizon for text', () => {
    const random = randomiser(3)
    const make = () => ({ data: new Uint8Array(600 * 800).fill(230), width: 600, height: 800 })

    const grain = make()
    for (let i = 0; i < grain.data.length; i++) grain.data[i] = 120 + random() * 135
    expect(detectSkew(grain).sure).toBe(false)

    const blobs = make()
    for (let n = 0; n < 90; n++) {
      const [cx, cy, r, v] = [random() * 600, random() * 800, 6 + random() * 50, random() * 255]
      for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(800, cy + r); y++) {
        for (let x = Math.max(0, Math.ceil(cx - r)); x < Math.min(600, cx + r); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) blobs.data[y * 600 + x] = v
        }
      }
    }
    expect(detectSkew(blobs).sure).toBe(false)

    const horizon = make()
    for (let y = 0; y < 800; y++) {
      for (let x = 0; x < 600; x++) if (y > 400 + x * 0.05) horizon.data[y * 600 + x] = 60
    }
    expect(detectSkew(horizon).sure).toBe(false)
  })

  it('does not guess when the tilt is past what it looks for', () => {
    expect(detectSkew(textPage(14)).sure).toBe(false)
  })
})

// a real 1x1 JPEG
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z',
  ),
  (c) => c.charCodeAt(0),
)

describe('straightened pages', () => {
  it.each([0, 90, 180, 270])(
    'keep their size and lie upright on a page rotated by %s',
    async (turn) => {
      const doc = await PDFDocument.create()
      const font = await doc.embedFont(StandardFonts.Helvetica)
      const page = doc.addPage([400, 600])
      page.drawText('old words', { x: 100, y: 100, font })
      page.setCropBox(20, 30, 300, 500)
      page.setRotation(degrees(turn))
      const before = pageView(page)
      await replaceWithPicture(doc, 0, JPEG.buffer as ArrayBuffer)
      expect(pageView(doc.getPage(0))).toEqual(before)

      const read = await getDocument({ data: await doc.save() }).promise
      const shown = await read.getPage(1)
      expect((await shown.getTextContent()).items).toEqual([])
      const { fnArray, argsArray } = await shown.getOperatorList()
      const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const moves = argsArray.filter((_, i) => fnArray[i] === OPS.transform) as number[][]
      const viewport = shown.getViewport({ scale: 1 })
      // the picture's own top left must come out at the top left of the view
      const user = moves.reduceRight(
        ([x, y], [a, b, c, d, e, f]) => [a * x + c * y + e, b * x + d * y + f],
        [0, 1],
      )
      const [left, top] = viewport.convertToViewportPoint(user[0], user[1])
      expect(left).toBeCloseTo(0)
      expect(top).toBeCloseTo(0)
      await read.loadingTask.destroy()
    },
  )

  it('hands back the very same bytes when nothing needs turning', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([200, 300])
    const file = new File([(await doc.save()) as BlobPart], 'scan.pdf')
    const out = await straightenPdf(file, { turns: [0.1], dpi: 200 })
    expect(await out.file.arrayBuffer()).toEqual(await file.arrayBuffer())
    expect(out.note).toMatch(/nothing changed/)
  })

  it('drops links and the old resources with the old content', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 300])
    page.node.set(PDFName.of('Annots'), doc.context.obj([]))
    await replaceWithPicture(doc, 0, JPEG.buffer as ArrayBuffer)
    expect(page.node.lookup(PDFName.of('Annots'))).toBeUndefined()
    expect(page.node.Resources()?.keys().map(String)).toEqual(['/XObject'])
  })
})
