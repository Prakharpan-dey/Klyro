import {
  degrees,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  rgb,
  decodePDFRawStream,
} from 'pdf-lib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { addBackground, fitPicture, opaqueShare, type PreparedPicture } from './background'

// a 2x1 PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADUlEQVR4nGP4z8AARgAO+gL+9R5MqQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)

async function picture(width = 200, height = 100): Promise<PreparedPicture> {
  return { blob: new Blob([PNG]), kind: 'png', width, height }
}

const toFile = async (doc: PDFDocument, name = 'a.pdf') =>
  new File([(await doc.save()) as BlobPart], name, { type: 'application/pdf' })

/** What a page draws, as pdf.js sees it: its operators in order. */
async function operators(file: File, index = 0) {
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await doc.getPage(index + 1)
  const { fnArray, argsArray } = await page.getOperatorList()
  const viewport = page.getViewport({ scale: 1 })
  await doc.loadingTask.destroy()
  return { fns: fnArray, args: argsArray, viewport }
}

async function streams(file: File, index = 0) {
  const doc = await PDFDocument.load(await file.arrayBuffer())
  const contents = doc.getPage(index).node.lookup(PDFName.of('Contents'))
  if (!(contents instanceof PDFArray)) throw new Error('not an array')
  return Array.from({ length: contents.size() }, (_, i) =>
    new TextDecoder().decode(decodePDFRawStream(contents.lookup(i) as PDFRawStream).decode()),
  )
}

const COLOUR = { backdrop: { kind: 'colour', colour: '#ff8000' }, opacity: 1 } as const

describe('addBackground', () => {
  it('draws before everything already on the page, and restores the state after', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 300])
    page.drawRectangle({ x: 5, y: 5, width: 10, height: 10, color: rgb(0, 0, 1) })
    page.drawRectangle({ x: 50, y: 5, width: 10, height: 10, color: rgb(0, 1, 0) })
    const file = await toFile(doc)
    const { file: out } = await addBackground(file, COLOUR)

    const parts = await streams(out)
    expect(parts[0]).toBe('q\n1 0 0 1 0 0 cm\n1 0.502 0 rg\n0 0 200 300 re\nf\nQ\n')
    expect(parts.slice(1).join('')).toContain('0 0 1 rg')
    const { fns } = await operators(out)
    expect(fns[0]).toBe(OPS.save)
    expect(fns.indexOf(OPS.constructPath)).toBeLessThan(fns.indexOf(OPS.restore))
  })

  it.each(['one stream', 'an array', 'a shared array', 'nothing'])(
    'copes with page contents that are %s',
    async (shape) => {
      const doc = await PDFDocument.create()
      const { context } = doc
      const make = (text: string) => context.register(context.stream(text))
      const shared = context.register(context.obj([make('q 1 0 0'), make('rg 1 1 5 5 re f Q')]))
      for (let i = 0; i < 2; i++) {
        const { node } = doc.addPage([200, 300])
        if (shape === 'one stream') node.set(PDFName.of('Contents'), make('0 0 9 9 re f'))
        if (shape === 'an array')
          node.set(PDFName.of('Contents'), context.obj([make('0 0 9 9 re f')]))
        if (shape === 'a shared array') node.set(PDFName.of('Contents'), shared)
        if (shape === 'nothing') node.delete(PDFName.of('Contents'))
      }
      const { file } = await addBackground(await toFile(doc), COLOUR)
      const old = { 'one stream': 1, 'an array': 1, 'a shared array': 2, nothing: 0 }[shape]!
      for (const index of [0, 1]) {
        const parts = await streams(file, index)
        expect(parts).toHaveLength(1 + old)
        expect(parts[0]).toContain('0 0 200 300 re')
        expect(parts.slice(1).join('')).not.toContain('200 300')
      }
    },
  )

  it.each([0, 90, 180, 270])(
    'covers what is seen, the right way up, on a cropped page rotated by %s',
    async (turn) => {
      const doc = await PDFDocument.create()
      const page = doc.addPage([400, 600])
      page.setCropBox(20, 30, 300, 500)
      page.setRotation(degrees(turn))
      const { file } = await addBackground(await toFile(doc), {
        backdrop: { kind: 'picture', picture: await picture(), fit: 'stretch' },
        opacity: 1,
      })
      const { fns, args, viewport } = await operators(file)
      const moves = args.filter((_, i) => fns[i] === OPS.transform) as number[][]
      const seen = (x: number, y: number) => {
        const user = moves.reduceRight(
          ([px, py], [a, b, c, d, e, f]) => [a * px + c * py + e, b * px + d * py + f],
          [x, y],
        )
        return viewport.convertToViewportPoint(user[0], user[1]).map(Math.round)
      }
      // the corners of the picture land on the corners of the view
      expect(seen(0, 1)).toEqual([0, 0])
      expect(seen(1, 1)).toEqual([Math.round(viewport.width), 0])
      expect(seen(0, 0)).toEqual([0, Math.round(viewport.height)])
    },
  )

  it('changes only the chosen pages, and leaves shared resources alone', async () => {
    const doc = await PDFDocument.create()
    const shared = doc.context.register(doc.context.obj({ XObject: {} }))
    for (let i = 0; i < 3; i++) {
      doc.addPage([200, 300]).node.set(PDFName.of('Resources'), shared)
    }
    const { file, note } = await addBackground(await toFile(doc), {
      backdrop: { kind: 'picture', picture: await picture(), fit: 'cover' },
      opacity: 0.4,
      pages: [1, 7],
    })
    expect(note).toBe('1 of 3 pp')
    expect((await operators(file, 0)).fns).toEqual([])
    const { fns, args } = await operators(file, 1)
    const image = fns.findIndex(
      (fn) => fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject,
    )
    expect(image).toBeGreaterThan(-1)
    expect(JSON.stringify(args[fns.indexOf(OPS.setGState)])).toContain('["ca",0.4]')
    const saved = await PDFDocument.load(await file.arrayBuffer())
    const plain = saved.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'))
    expect(plain?.toString().replace(/\s/g, '')).toBe('<<>>')
  })

  it('says when none of the pages exist, or the file is locked or broken', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    await expect(addBackground(await toFile(doc), { ...COLOUR, pages: [4] })).rejects.toThrow(
      /it has 1 pp/,
    )
    await expect(addBackground(new File(['junk'], 'b.pdf'), COLOUR)).rejects.toThrow(
      'b.pdf could not be read as a PDF',
    )
  })
})

describe('fitPicture', () => {
  it('fills, fits or stretches, always centred', () => {
    const wide = { width: 200, height: 100 }
    const page = { width: 100, height: 100 }
    expect(fitPicture(wide, page, 'cover')).toEqual({ x: -50, y: 0, width: 200, height: 100 })
    expect(fitPicture(wide, page, 'contain')).toEqual({ x: 0, y: 25, width: 100, height: 50 })
    expect(fitPicture(wide, page, 'stretch')).toEqual({ x: 0, y: 0, width: 100, height: 100 })
  })
})

describe('opaqueShare', () => {
  it('counts only pixels nothing shows through', () => {
    const pixels = Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 0, 9, 9, 9, 128, 1, 1, 1, 255])
    expect(opaqueShare(pixels)).toBe(0.5)
  })
})
