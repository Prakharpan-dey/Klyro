import {
  decodePDFRawStream,
  degrees,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it, vi } from 'vitest'

/**
 * A box that is off by a few points is the failure that matters here: it leaves
 * part of a name showing while the tool reports success. So the boxes are
 * checked against where the font itself says the letters are, and the painted
 * rectangles are recorded from a stand-in for the canvas.
 */

const PIXEL = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)
const painted: number[][] = []

vi.mock('pdfjs-dist', () => import('pdfjs-dist/legacy/build/pdf.mjs'))
vi.mock('../core/pdfjs', () => ({
  openPdf: async (file: File) =>
    getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise,
  closePdf: (doc: { loadingTask: { destroy: () => Promise<void> } }) => doc.loadingTask.destroy(),
  renderPage: async (
    doc: Awaited<ReturnType<typeof getDocument>['promise']>,
    index: number,
    scale: number,
  ) => {
    const { width, height } = (await doc.getPage(index + 1)).getViewport({ scale })
    return {
      width: Math.ceil(width),
      height: Math.ceil(height),
      getContext: () => ({ fillRect: (...r: number[]) => painted.push(r) }),
      toBlob: (done: (b: Blob) => void) => done(new Blob([PIXEL as BlobPart])),
    }
  },
}))

const { findOnPage, matchLetters } = await import('./findText')
const { redactPdf } = await import('./redact')

/** A picture stays as it is; everything else is unpacked. */
function tryDecode(stream: PDFRawStream): Uint8Array {
  try {
    return decodePDFRawStream(stream).decode()
  } catch {
    return stream.contents
  }
}

type Draw = (page: PDFPage, font: PDFFont, doc: PDFDocument) => void

type Put = (text: string, x: number, y: number) => void

async function make(draw: Draw, size: [number, number] = [400, 560]) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage(size)
  draw(page, font, doc)
  const file = new File([(await doc.save()) as BlobPart], 'a.pdf', { type: 'application/pdf' })
  return { file, font }
}

async function search(file: File, ...terms: string[]) {
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const view = (await doc.getPage(1)).getViewport({ scale: 1 })
  const { matches: found, unsure } = await findOnPage(doc, 0, terms)
  const boxes = found.map((m) =>
    m.boxes.map((b) => ({
      left: b.x * view.width,
      top: b.y * view.height,
      right: (b.x + b.w) * view.width,
      bottom: (b.y + b.h) * view.height,
    })),
  )
  await doc.loadingTask.destroy()
  return { found, unsure, boxes, view }
}

describe('finding a term', () => {
  it.each([
    'This little bill will list it: WAMMOWOMAN',
    'WAMMOWOMAN will list it',
    'MMMMMMMMMM WAMMOWOMAN iiiiiiiiiiii',
  ])('covers all of a wide word among narrow letters, and little else: %s', async (line) => {
    const { file, font } = await make((page, f) =>
      page.drawText(line, { x: 20, y: 300, size: 14, font: f }),
    )
    const { boxes } = await search(file, 'wammowoman')
    expect(boxes).toHaveLength(1)
    const [[box]] = boxes
    const left = 20 + font.widthOfTextAtSize(line.slice(0, line.indexOf('WAMM')), 14)
    const right = left + font.widthOfTextAtSize('WAMMOWOMAN', 14)
    expect(box.left).toBeLessThan(left)
    expect(box.left).toBeGreaterThan(left - 3)
    expect(box.right).toBeGreaterThan(right)
    expect(box.right).toBeLessThan(right + 5)
    // from above the capitals to below the tails, measured from the top
    expect(box.top).toBeLessThan(560 - 300 - 11)
    expect(box.bottom).toBeGreaterThan(560 - 300 + 3)
  })

  it.each([0, 90, 180, 270])('covers it on a page turned %i° and cropped', async (turn) => {
    const { file, font } = await make((page, f) => {
      page.drawText('id: ZEBRASECRET ok', { x: 60, y: 300, size: 12, font: f })
      page.setCropBox(40, 100, 320, 420)
      page.setRotation(degrees(turn))
    })
    const { boxes, view } = await search(file, 'zebrasecret')
    const x0 = 60 + font.widthOfTextAtSize('id: ', 12)
    const ends = [
      view.convertToViewportPoint(x0, 298),
      view.convertToViewportPoint(x0 + font.widthOfTextAtSize('ZEBRASECRET', 12), 308),
    ]
    const [[box]] = boxes
    expect(box.left).toBeLessThan(Math.min(ends[0][0], ends[1][0]))
    expect(box.right).toBeGreaterThan(Math.max(ends[0][0], ends[1][0]))
    expect(box.top).toBeLessThan(Math.min(ends[0][1], ends[1][1]))
    expect(box.bottom).toBeGreaterThan(Math.max(ends[0][1], ends[1][1]))
    expect((box.right - box.left) * (box.bottom - box.top)).toBeLessThan(2500)
  })

  it('finds a word drawn in pieces, spaced out, or over two lines', async () => {
    const { file } = await make((page, font) => {
      const put = (text: string, x: number, y: number) =>
        page.drawText(text, { x, y, size: 12, font })
      put('Pri', 20, 500)
      put('ya', 20 + font.widthOfTextAtSize('Pri', 12), 500)
      ;[...'PRIYA'].forEach((c, i) => put(c, 20 + i * 13, 450))
      put('signed by Pri-', 20, 400)
      put('ya and others', 20, 386)
    })
    const { boxes } = await search(file, 'Priya')
    expect(boxes).toHaveLength(3)
    // the one over two lines gets a box on each
    expect(boxes[2]).toHaveLength(2)
  })

  it('does not run two words, or two lines, together', async () => {
    const { file } = await make((page, font) => {
      page.drawText('the pan', { x: 20, y: 400, size: 12, font })
      page.drawText('me too', { x: 20, y: 386, size: 12, font })
    })
    expect((await search(file, 'them', 'hep')).found).toEqual([])
    expect((await search(file, 'pan me')).found).toHaveLength(1)
  })

  // each of these once left a copy on show while another was covered
  it.each<[string, string, number, (put: Put, wide: (t: string) => number) => void]>([
    [
      'broken over two lines',
      'ZEBRASECRET',
      1,
      (put) => (put('ZEBRA', 20, 400), put('SECRET', 20, 386)),
    ],
    [
      'a number over two lines',
      '4111111122223333',
      1,
      (put) => (put('41111111', 20, 400), put('22223333', 20, 386)),
    ],
    [
      'spaced very wide',
      'ZEBRA',
      1,
      (put) => [...'ZEBRA'].forEach((c, i) => put(c, 20 + i * 24, 400)),
    ],
    ['typed with spaces', 'ZEBRA', 1, (put) => put('Z E B R A', 20, 400)],
    ['a number typed with dashes', '4111 1111 2222', 1, (put) => put('4111-1111-2222', 20, 400)],
    ['a number typed without', '4111-1111-2222', 1, (put) => put('411111112222', 20, 400)],
    [
      'each letter printed twice to look bold',
      'ZEBRA',
      1,
      (put, wide) =>
        [...'ZEBRA'].forEach((c, i, all) => {
          const x = 20 + wide(all.slice(0, i).join(''))
          put(c, x, 400)
          put(c, x + 0.4, 400)
        }),
    ],
    [
      'letters drawn in another order',
      'ZEBRA',
      1,
      (put, wide) =>
        [3, 0, 4, 1, 2].forEach((i) => put('ZEBRA'[i], 20 + wide('ZEBRA'.slice(0, i)), 400)),
    ],
  ])('finds a term %s', async (_, term, boxCount, draw) => {
    const { file } = await make((page, font) =>
      draw(
        (text, x, y) => page.drawText(text, { x, y, size: 12, font }),
        (text) => font.widthOfTextAtSize(text, 12),
      ),
    )
    const { boxes } = await search(file, term)
    expect(boxes.flat()).toHaveLength(boxCount)
  })

  it('says so when a short term is only there in pieces', async () => {
    const { file } = await make((page, font) => {
      page.drawText('R A O', { x: 20, y: 400, size: 12, font })
    })
    const { found, unsure } = await search(file, 'Rao')
    expect(found).toEqual([])
    expect(unsure).toEqual(['Rao'])
  })

  it('follows text inside a placed drawing', async () => {
    const { file: inner } = await make((page, f) =>
      page.drawText('ab SECRET', { x: 10, y: 10, size: 10, font: f }),
    )
    const doc = await PDFDocument.create()
    const page = doc.addPage([400, 400])
    const [form] = await doc.embedPdf(await inner.arrayBuffer())
    page.drawPage(form, { x: 100, y: 50, xScale: 0.5, yScale: 0.5 })
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const { boxes } = await search(new File([(await doc.save()) as BlobPart], 'b.pdf'), 'secret')
    const left = 100 + (10 + font.widthOfTextAtSize('ab ', 10)) / 2
    expect(boxes[0][0].left).toBeGreaterThan(left - 3)
    expect(boxes[0][0].left).toBeLessThan(left)
  })

  it('covers a form answer that says it', async () => {
    const { file } = await make((page, _, doc) => {
      const field = doc.getForm().createTextField('card')
      field.setText('CARD998877')
      field.addToPage(page, { x: 50, y: 100, width: 120, height: 20 })
    })
    const [[box]] = (await search(file, 'card998877')).boxes
    expect(box.left).toBeLessThan(50)
    expect(box.right).toBeGreaterThan(170)
    expect(box.top).toBeLessThan(560 - 120)
    expect(box.bottom).toBeGreaterThan(560 - 100)
  })

  it('ignores case and accents, and an empty term', () => {
    const letters = [...'José'].map((text, i) => ({
      text,
      rect: [i, 0, i + 1, 1] as [number, number, number, number],
      start: [i, 0] as [number, number],
      end: [i + 1, 0] as [number, number],
      em: 1,
    }))
    expect(matchLetters(letters, 'JOSE').rects).toEqual([[[0, 0, 4, 1]]])
    expect(matchLetters(letters, '  ').rects).toEqual([])
    expect(matchLetters(letters, '(').rects).toEqual([])
  })
})

describe('redacting', () => {
  it('paints over a drawn box and keeps the page the way it was seen', async () => {
    const { file } = await make((page, f) => {
      page.drawText('anything', { x: 60, y: 300, size: 12, font: f })
      page.setRotation(degrees(90))
    })
    painted.length = 0
    const out = await redactPdf(file, {
      boxes: [{ page: 0, x: 0.25, y: 0.5, w: 0.5, h: 0.25 }],
      terms: [],
      dpi: 72,
    })
    const page = (await PDFDocument.load(await out.file.arrayBuffer())).getPage(0)
    expect(page.getSize()).toEqual({ width: 560, height: 400 })
    expect(page.getRotation().angle).toBe(0)
    expect(painted).toEqual([[140, 200, 280, 100]])
    expect(out.warning).toBeUndefined()
  })

  it('leaves nothing to select, copy or dig out of a redacted page', async () => {
    const { file } = await make((page, f, doc) => {
      page.drawText('Call Priya on 98765', { x: 60, y: 300, size: 12, font: f })
      const field = doc.getForm().createTextField('who')
      field.setText('Priya')
      field.addToPage(page, { x: 50, y: 100, width: 120, height: 20 })
      doc.setTitle('About Priya')
      doc.addPage([400, 560]).drawText('an ordinary page', { x: 60, y: 300, size: 12, font: f })
    })
    const out = await redactPdf(file, { boxes: [], terms: ['Priya'], dpi: 72 })
    const bytes = new Uint8Array(await out.file.arrayBuffer())

    // what select-all and copy would give
    const pdf = await getDocument({ data: bytes.slice() }).promise
    const copied = async (n: number) =>
      (await (await pdf.getPage(n)).getTextContent()).items
        .map((item) => ('str' in item ? item.str : ''))
        .join('')
    expect(await copied(1)).toBe('')
    expect(await copied(2)).toBe('an ordinary page')
    expect(await (await pdf.getPage(1)).getAnnotations()).toEqual([])
    await pdf.loadingTask.destroy()

    // and what someone taking the file apart would find
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(doc.getTitle()).toBeUndefined()
    const [redacted] = doc.getPages()
    // with no fonts on the page there can be no text on it
    expect(redacted.node.Resources()?.lookup(PDFName.of('Font'), PDFDict).keys()).toEqual([])
    const hex = (text: string, pad: number) =>
      [...text].map((c) => c.charCodeAt(0).toString(16).padStart(pad, '0')).join('')
    for (const [, object] of doc.context.enumerateIndirectObjects()) {
      const text =
        object instanceof PDFRawStream
          ? new TextDecoder('latin1').decode(tryDecode(object))
          : object.toString()
      for (const form of ['priya', hex('Priya', 2), hex('Priya', 4)]) {
        expect(text.toLowerCase()).not.toContain(form)
      }
    }
  })

  it('rebuilds a page that only mentions the term out of sight', async () => {
    const { file } = await make((page, f, doc) => {
      page.drawText('Priya', { x: 60, y: 300, size: 12, font: f })
      const other = doc.addPage([400, 560])
      const choice = doc.getForm().createDropdown('approver')
      choice.addOptions(['Nobody', 'Priya'])
      choice.select('Nobody')
      choice.addToPage(other, { x: 20, y: 100, width: 150, height: 20 })
      doc.addPage([400, 560])
    })
    const out = await redactPdf(file, { boxes: [], terms: ['Priya'], dpi: 72 })
    expect(out.covered).toBe(1)
    expect(out.rebuilt).toBe(2)
    const doc = await PDFDocument.load(await out.file.arrayBuffer())
    const all = doc.context.enumerateIndirectObjects().map(([, o]) => o.toString())
    expect(all.join(' ')).not.toMatch(/Priya|5072697961|00500072006900790061/i)
  })

  it('names a term it could not find instead of claiming success', async () => {
    const { file } = await make((page, f) =>
      page.drawText('Priya', { x: 60, y: 300, size: 12, font: f }),
    )
    const params = { boxes: [], dpi: 72 }
    const out = await redactPdf(file, { ...params, terms: ['Priya', 'Sharma'] })
    expect(out.covered).toBe(1)
    expect(out.warning).toContain('Not found, so not covered: Sharma.')
    await expect(redactPdf(file, { ...params, terms: ['Sharma'] })).rejects.toThrow('Sharma')
  })
})
