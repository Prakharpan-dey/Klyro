import { PDFDict, PDFDocument, PDFName, type PDFRef } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { MB, splitBySize } from './splitSize'

const KB = 1024

/** Bytes that do not compress, the same every run. */
function noise(length: number, seed: number) {
  const out = new Uint8Array(length)
  let state = seed + 1
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    out[i] = state >> 16
  }
  return out
}

interface Options {
  /** every page lists every picture, as some programs write them */
  sharedList?: boolean
  linkAll?: boolean
}

/** One page per entry, each with a picture of that many bytes. */
async function makePdf(weights: number[], { sharedList, linkAll }: Options = {}): Promise<File> {
  const doc = await PDFDocument.create()
  const pictures = weights.map((bytes, i) =>
    doc.context.register(
      doc.context.stream(noise(bytes, i), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: bytes,
        Height: 1,
        BitsPerComponent: 8,
        ColorSpace: 'DeviceGray',
      }),
    ),
  )
  const all = doc.context.register(
    doc.context.obj(Object.fromEntries(pictures.map((ref, i) => [`Im${i}`, ref]))),
  )
  weights.forEach((_, i) => {
    const page = doc.addPage([200 + i, 300])
    const own: PDFRef | PDFDict = sharedList ? all : doc.context.obj({ [`Im${i}`]: pictures[i] })
    page.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: own }))
    const draw = doc.context.register(doc.context.stream(`q 200 0 0 300 0 0 cm /Im${i} Do Q`))
    page.node.set(PDFName.of('Contents'), draw)
  })
  if (linkAll) {
    const pages = doc.getPages()
    pages[0].node.set(
      PDFName.of('Annots'),
      doc.context.obj(
        pages.map((p) => ({ Subtype: 'Link', Rect: [0, 0, 9, 9], Dest: [p.ref, 'Fit'] })),
      ),
    )
  }
  return new File([(await doc.save()) as BlobPart], 'big.pdf', { type: 'application/pdf' })
}

async function widths(file: File) {
  const doc = await PDFDocument.load(await file.arrayBuffer())
  return doc.getPages().map((p) => p.getWidth() - 200)
}

describe('splitBySize', () => {
  const uneven = Array.from({ length: 40 }, (_, i) => (5 + ((i * 7) % 23)) * KB)

  it.each([
    ['its own pictures on each page', {}],
    ['one picture list shared by all pages', { sharedList: true }],
    ['links from page 1 to every page', { linkAll: true }],
  ])('keeps every part under the limit, in order: %s', async (_, options) => {
    const limit = 100 * KB
    let saves = 0
    const parts = await splitBySize(await makePdf(uneven, options), {
      limit,
      onSave: () => saves++,
    })
    for (const part of parts) {
      expect(part.file.size).toBeLessThanOrEqual(limit)
      expect(part.warning).toBeUndefined()
    }
    const order = (await Promise.all(parts.map((p) => widths(p.file)))).flat()
    expect(order).toEqual(uneven.map((_, i) => i))
    // the pages weigh about 620 KB in all, so this is close to the fewest files
    expect(parts.length).toBeLessThanOrEqual(9)
    expect(saves).toBeLessThanOrEqual(parts.length * 3)
  })

  it('gives a page over the limit a file of its own and says which', async () => {
    const parts = await splitBySize(await makePdf([10 * KB, 80 * KB, 10 * KB, 10 * KB]), {
      limit: 50 * KB,
    })
    expect(parts.map((p) => p.note)).toEqual(['page 1', 'page 2', 'pages 3-4'])
    expect(parts.map((p) => p.file.name)).toEqual([
      'big-part-01.pdf',
      'big-part-02.pdf',
      'big-part-03.pdf',
    ])
    expect(parts[1].warning).toMatch(/^Page 2 is 0\.08 MB/)
    expect(parts[0].warning).toBeUndefined()
  })

  it('pads numbers to the same width past 99 parts', async () => {
    const parts = await splitBySize(await makePdf(Array<number>(101).fill(2 * KB)), {
      limit: 3.5 * KB,
    })
    expect(parts).toHaveLength(101)
    expect(parts[0].file.name).toBe('big-part-001.pdf')
  })

  it('leaves a file that already fits alone', async () => {
    const file = await makePdf([KB])
    const [only] = await splitBySize(file, { limit: MB })
    expect(only.file).toBe(file)
    expect(only.warning).toContain('Already within')
  })

  it('stops when told to', async () => {
    const stop = new AbortController()
    const file = await makePdf([20 * KB, 20 * KB])
    const run = splitBySize(file, {
      limit: 25 * KB,
      signal: stop.signal,
      onSave: () => stop.abort(),
    })
    await expect(run).rejects.toThrow()
  })

  it('names a file it cannot read', async () => {
    await expect(splitBySize(new File(['x'], 'bad.pdf'), { limit: 1 })).rejects.toThrow('bad.pdf')
  })
})
