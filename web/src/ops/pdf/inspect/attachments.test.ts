import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url', async () => {
  const { createRequire } = await import('node:module')
  const resolve = createRequire(import.meta.url)
  return { default: resolve.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') }
})

const { attachmentName, changeAttachments, namesForAdded, readAttachments } =
  await import('./attachments')
const { encryptPdf, expandPdf } = await import('../core/qpdf')
const { bytesAsText } = await import('../secure/privacy')

const latin = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
/** every byte value, so any text conversion on the way would show */
const BINARY = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31 + (i >> 8)) & 255)
const pdfFile = async (doc: PDFDocument) =>
  new File([(await doc.save()) as BlobPart], 'host.pdf', { type: 'application/pdf' })

/** notes.txt on the document, secret.bin clipped to page 2 and also "associated". */
async function fixture() {
  const doc = await PDFDocument.create()
  doc.addPage([200, 200])
  const page = doc.addPage([200, 200])
  await doc.attach(latin('KEEPMARK plain words'), 'notes.txt', { description: 'Kept notes' })
  const { context } = doc
  const data = context.register(
    context.flateStream(latin('SECRETMARK '.repeat(50)), {
      Type: 'EmbeddedFile',
      Params: { Size: 550 },
    }),
  )
  const spec = context.register(
    context.obj({
      Type: 'Filespec',
      F: PDFString.of('C:\\\\Users\\\\sam\\\\secret.bin'),
      EF: { F: data },
    }),
  )
  const popup = context.nextRef()
  const clip = context.register(
    context.obj({
      Type: 'Annot',
      Subtype: 'FileAttachment',
      Rect: [1, 1, 9, 9],
      FS: spec,
      Popup: popup,
    }),
  )
  context.assign(
    popup,
    context.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [1, 1, 9, 9], Parent: clip }),
  )
  page.node.set(PDFName.of('Annots'), context.obj([clip, popup]))
  doc.catalog.set(PDFName.of('AF'), context.obj([spec]))
  return pdfFile(doc)
}
const searchable = async (file: File) =>
  bytesAsText(new Uint8Array(await (await expandPdf(file)).file.arrayBuffer()))

describe('attachments', () => {
  it('lists files on the document and on its pages, once each', async () => {
    const list = await readAttachments(await fixture())
    expect(list).toMatchObject([
      { id: 0, name: 'notes.txt', description: 'Kept notes', pages: [], size: 20 },
      { id: 1, name: 'secret.bin', pages: [1], size: 550 },
    ])
    expect(await list[1].read()).toEqual(latin('SECRETMARK '.repeat(50)))
  })

  it('come back byte for byte, here and in another reader', async () => {
    const add = [
      new File([BINARY], 'plain (1).bin', { type: 'application/octet-stream' }),
      new File([BINARY.slice(0, 77)], 'résumé 履歴.txt', { type: 'text/plain' }),
      new File([], 'empty.dat'),
    ]
    const out = await changeAttachments(await fixture(), { remove: [], add })
    const list = await readAttachments(out.file)
    const bytes = Object.fromEntries(
      await Promise.all(list.map(async (a) => [a.name, await a.read()] as const)),
    )
    expect(bytes['plain (1).bin']).toEqual(BINARY)
    expect(bytes['résumé 履歴.txt']).toEqual(BINARY.slice(0, 77))
    expect(bytes['empty.dat']).toEqual(new Uint8Array())
    expect(bytes['notes.txt']).toEqual(latin('KEEPMARK plain words'))

    const pdf = await getDocument({ data: new Uint8Array(await out.file.arrayBuffer()) }).promise
    const seen = (await pdf.getAttachments())!
    expect([...seen.values()].map((a) => a.filename).sort()).toEqual(
      ['empty.dat', 'notes.txt', 'plain (1).bin', 'résumé 履歴.txt'].sort(),
    )
    expect(new Uint8Array((await pdf.getAttachmentContent('plain (1).bin'))!)).toEqual(BINARY)
    await pdf.loadingTask.destroy()
  })

  it('leaves nothing of a removed file in the bytes', async () => {
    const file = await fixture()
    expect(await searchable(file)).toContain('SECRETMARK')
    const out = await changeAttachments(file, { remove: [1], add: [] })
    expect(out.warning).toBeUndefined()
    const text = await searchable(out.file)
    expect(text).toContain('KEEPMARK')
    expect(text).not.toContain('SECRETMARK')
    expect(text).not.toContain('secret.bin')
    expect((await readAttachments(out.file)).map((a) => a.name)).toEqual(['notes.txt'])
    const doc = await PDFDocument.load(await out.file.arrayBuffer())
    expect(doc.getPageCount()).toBe(2)
    expect(doc.getPage(1).node.Annots()).toBeUndefined()
    // pdf-lib lists the kept file here as well
    expect(doc.catalog.lookup(PDFName.of('AF'), PDFArray).size()).toBe(1)
  })

  it('removes a listed file and keeps data that another file still uses', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    const { context } = doc
    const data = context.register(context.flateStream(BINARY, { Type: 'EmbeddedFile' }))
    const spec = (name: string) =>
      context.register(context.obj({ F: PDFString.of(name), EF: { F: data } }))
    const names = [PDFString.of('a'), spec('a.bin'), PDFString.of('b'), spec('b.bin')]
    // split over a nested tree, as large files do
    const kids = [names.slice(0, 2), names.slice(2)].map((n) =>
      context.register(context.obj({ Names: n })),
    )
    doc.catalog.set(PDFName.of('Names'), context.obj({ EmbeddedFiles: { Kids: kids } }))
    doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseAttachments'))
    const file = await pdfFile(doc)

    const one = await changeAttachments(file, { remove: [0], add: [] })
    const left = await readAttachments(one.file)
    expect(left.map((a) => a.name)).toEqual(['b.bin'])
    expect(await left[0].read()).toEqual(BINARY)

    const none = await changeAttachments(file, { remove: [0, 1], add: [] })
    expect(await readAttachments(none.file)).toEqual([])
    const bare = await PDFDocument.load(await none.file.arrayBuffer())
    expect(bare.catalog.has(PDFName.of('PageMode'))).toBe(false)
  })

  it('never replaces a file that has the same name', async () => {
    const add = ['NOTES.txt', 'notes.txt'].map((name) => new File(['new'], name))
    const out = await changeAttachments(await fixture(), { remove: [], add })
    const list = await readAttachments(out.file)
    expect(list.map((a) => a.name).sort()).toEqual(
      ['NOTES (2).txt', 'notes (3).txt', 'notes.txt', 'secret.bin'].sort(),
    )
    const kept = list.find((a) => a.name === 'notes.txt')!
    expect(await kept.read()).toEqual(latin('KEEPMARK plain words'))
    // a name freed by a removal in the same step can be used again
    const swapped = await changeAttachments(await fixture(), { remove: [0], add: [add[1]] })
    const names = (await readAttachments(swapped.file)).map((a) => a.name)
    expect(names.sort()).toEqual(['notes.txt', 'secret.bin'])
  })

  it('uses only the last part of a stored path', () => {
    expect(attachmentName(['../../etc/passwd'])).toBe('passwd')
    expect(attachmentName(['C:\\Windows\\evil.exe'])).toBe('evil.exe')
    expect(attachmentName(['..', '/', 'fine.txt'])).toBe('fine.txt')
    expect(attachmentName([])).toBe('attachment')
    expect(namesForAdded(['a'], ['A', 'a'])).toEqual(['A (2)', 'a (3)'])
  })

  it('says so rather than hand over a file it cannot unpack', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    await doc.attach(BINARY, 'odd.bin')
    await doc.flush()
    for (const [, object] of doc.context.enumerateIndirectObjects()) {
      const dict = (object as { dict?: unknown }).dict
      if (dict instanceof PDFDict && dict.get(PDFName.of('Type')) === PDFName.of('EmbeddedFile')) {
        dict.set(PDFName.of('DecodeParms'), doc.context.obj({ Predictor: 12 }))
      }
    }
    const [odd] = await readAttachments(await pdfFile(doc))
    await expect(odd.read()).rejects.toThrow('odd.bin is stored in a way')
  })

  it('handles files without any, and names ones it cannot open', async () => {
    const doc = await PDFDocument.create()
    doc.addPage()
    // a reference to a file kept elsewhere is not an attachment
    doc.catalog.set(
      PDFName.of('Names'),
      doc.context.obj({
        EmbeddedFiles: { Names: [PDFHexString.fromText('x'), { F: PDFString.of('x.txt') }] },
      }),
    )
    const file = await pdfFile(doc)
    expect(await readAttachments(file)).toEqual([])
    const { file: locked } = await encryptPdf(file, {
      userPassword: 'pw',
      allowPrinting: true,
      allowCopying: true,
      allowModifying: true,
    })
    await expect(readAttachments(locked)).rejects.toThrow('is password protected')
    await expect(readAttachments(new File(['x'], 'bad.pdf'))).rejects.toThrow('bad.pdf')
  })
})
