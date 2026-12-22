import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  degrees,
  type PDFRef,
} from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { inspectionToText, inspectPdfContents, type PdfInspection } from './inspector'
import { writeOutline } from '../core/outline'

vi.mock('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url', async () => {
  const { createRequire } = await import('node:module')
  const resolve = createRequire(import.meta.url)
  return { default: resolve.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') }
})

const toFile = async (doc: PDFDocument, useObjectStreams = true) =>
  new File([(await doc.save({ useObjectStreams })) as BlobPart], 'a.pdf', {
    type: 'application/pdf',
  })

const share = (report: PdfInspection, category: string) =>
  report.space.find((s) => s.category === category)!.bytes
const total = (report: PdfInspection) => report.space.reduce((n, s) => n + s.bytes, 0)

/** A font whose program is `size` bytes of filler, as a subset would be stored. */
function addFont(doc: PDFDocument, name: string, size: number): PDFRef {
  const { context } = doc
  const program = context.register(context.stream(new Uint8Array(size)))
  const descriptor = context.register(
    context.obj({ Type: 'FontDescriptor', FontName: name, FontFile2: program }),
  )
  const letters = context.register(context.stream('letter map'))
  return context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'TrueType',
      BaseFont: name,
      FontDescriptor: descriptor,
      ToUnicode: letters,
    }),
  )
}

function addForm(doc: PDFDocument, resources: Record<string, unknown>): PDFRef {
  const { context } = doc
  return context.register(
    context.stream('q Q', {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 10, 10],
      Resources: context.obj(resources as never),
    }),
  )
}

describe('inspectPdfContents', () => {
  it('splits the file size into parts that add up to it', async () => {
    const doc = await PDFDocument.create()
    const { context } = doc
    const page = doc.addPage()
    page.drawText('Hello')
    page.node.setFontDictionary(PDFName.of('F9'), addFont(doc, 'ABCDEF+Filler', 3000))
    const mask = context.register(
      context.stream(new Uint8Array(500), { Subtype: 'Image', Width: 20, Height: 25 }),
    )
    const picture = context.register(
      context.stream(new Uint8Array(2000), {
        Type: 'XObject',
        Subtype: 'Image',
        Width: 40,
        Height: 50,
        Filter: 'DCTDecode',
        SMask: mask,
      }),
    )
    page.node.setXObject(PDFName.of('Im0'), picture)
    await doc.attach(
      new Uint8Array(4000).map((_, i) => (i * 7919) % 251),
      'data.bin',
    )

    for (const objectStreams of [true, false]) {
      const file = await toFile(doc, objectStreams)
      const report = await inspectPdfContents(file)
      expect(total(report)).toBe(file.size)
      expect(share(report, 'images')).toBe(2500)
      expect(share(report, 'fonts')).toBe(3000 + 'letter map'.length)
      expect(share(report, 'attachments')).toBeGreaterThan(100)
      expect(share(report, 'content')).toBeGreaterThan(0)
      expect(share(report, 'other')).toBeGreaterThan(0)
      expect(report.attachments).toBe(1)
      expect(report.strayImages).toBe(0)
      expect(report.images).toEqual([
        {
          width: 40,
          height: 50,
          format: 'JPEG',
          bytes: 2500,
          transparent: true,
          pages: [0],
        },
      ])
    }
  })

  it('finds fonts and images inside nested forms that point back at each other', async () => {
    const doc = await PDFDocument.create()
    const { context } = doc
    doc.addPage()
    const page = doc.addPage()
    const image = context.register(
      context.stream('x', { Subtype: 'Image', Width: 3, Height: 4, Filter: 'FlateDecode' }),
    )
    const inner = addForm(doc, {
      Font: { F1: addFont(doc, 'ABCDEF+Deep', 10) },
      XObject: { Im: image },
    })
    const outer = addForm(doc, { XObject: { Inner: inner } })
    // the inner form lists the outer one again
    const back = context.lookup(inner) as unknown as { dict: import('pdf-lib').PDFDict }
    const resources = back.dict.lookup(PDFName.of('Resources')) as import('pdf-lib').PDFDict
    const list = resources.lookup(PDFName.of('XObject')) as import('pdf-lib').PDFDict
    list.set(PDFName.of('Loop'), outer)
    page.node.setXObject(PDFName.of('Outer'), outer)

    const report = await inspectPdfContents(await toFile(doc))
    expect(report.fonts).toEqual([
      {
        name: 'Deep',
        type: 'TrueType',
        embedded: true,
        subset: true,
        standard: false,
        copies: 1,
        bytes: 10,
        pages: [1],
      },
    ])
    expect(report.images).toMatchObject([{ width: 3, height: 4, pages: [1] }])
  })

  it('reads resources, boxes and rotation written on a parent page node', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([200, 300])
    doc.addPage([200, 300])
    const parent = page.node.Parent()!
    const font = await doc.embedFont(StandardFonts.Helvetica)
    parent.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: font.ref } }))
    parent.set(PDFName.of('MediaBox'), doc.context.obj([10, 20, 210, 320]))
    parent.set(PDFName.of('Rotate'), PDFNumber.of(90))
    for (const { node } of doc.getPages()) {
      for (const key of ['Resources', 'MediaBox', 'Rotate']) node.delete(PDFName.of(key))
    }
    const report = await inspectPdfContents(await toFile(doc))
    expect(report.fonts).toMatchObject([
      { name: 'Helvetica', embedded: false, standard: true, subset: false, pages: [0, 1] },
    ])
    expect(report.pageGroups).toEqual([
      {
        pages: [0, 1],
        // 300 × 200 points once turned
        widthMm: 105.8,
        heightMm: 70.6,
        rotation: 90,
        boxes: [{ name: 'Media', box: [10, 20, 210, 320] }],
      },
    ])
  })

  it('groups pages by their boxes and measures what is left after cropping', async () => {
    const doc = await PDFDocument.create()
    for (let i = 0; i < 4; i++) doc.addPage([595.28, 841.89])
    doc.getPage(1).setCropBox(50, 60, 144, 72)
    doc.getPage(3).setRotation(degrees(-90))
    const { pageGroups } = await inspectPdfContents(await toFile(doc))
    expect(pageGroups.map((g) => [g.pages, g.widthMm, g.heightMm, g.rotation])).toEqual([
      [[0, 2], 210, 297, 0],
      [[1], 50.8, 25.4, 0],
      [[3], 297, 210, 270],
    ])
    expect(pageGroups[1].boxes[1]).toEqual({ name: 'Crop', box: [50, 60, 194, 132] })
  })

  it('counts links, fields, bookmarks and signatures', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const { context } = doc
    page.node.set(
      PDFName.of('Annots'),
      context.obj([
        context.register(
          context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], A: { S: 'URI' } }),
        ),
      ]),
    )
    doc.getForm().createTextField('name').addToPage(page)
    const signature = (name: string, value: object = {}) =>
      context.register(context.obj({ FT: 'Sig', T: PDFString.of(name), ...value }))
    const list = doc.catalog.getOrCreateAcroForm().dict.lookup(PDFName.of('Fields')) as PDFArray
    list.push(signature('empty'))
    list.push(signature('signed', { V: { Type: 'Sig', Contents: PDFString.of('sig') } }))
    await writeOutline(doc, [
      { title: 'One', page: 0, children: [{ title: 'Two', page: 0, children: [] }] },
    ])
    const plain = await inspectPdfContents(await toFile(doc))
    expect(plain).toMatchObject({
      version: '1.7',
      links: 1,
      bookmarks: 2,
      formFields: 3,
      signatures: 1,
      tagged: false,
      webOptimised: false,
    })

    doc.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }))
    doc.catalog.set(PDFName.of('StructTreeRoot'), context.obj({ Type: 'StructTreeRoot' }))
    doc.catalog.set(PDFName.of('Version'), PDFName.of('2.0'))
    expect(await inspectPdfContents(await toFile(doc))).toMatchObject({
      tagged: true,
      version: '2.0',
    })
  })

  it('spots a web-optimised file, and one edited since', async () => {
    const { linearizePdf } = await import('../core/qpdf')
    const doc = await PDFDocument.create()
    doc.addPage()
    const { file } = await linearizePdf(await toFile(doc))
    expect((await inspectPdfContents(file)).webOptimised).toBe(true)
    const edited = new File([file, '\n% more'], 'b.pdf')
    expect((await inspectPdfContents(edited)).webOptimised).toBe(false)
  })

  it('writes a report naming what it found', async () => {
    const doc = await PDFDocument.create()
    doc.addPage().drawText('Hi')
    const text = inspectionToText(await inspectPdfContents(await toFile(doc)))
    expect(text).toContain('PDF version: 1.7')
    expect(text).toContain('Helvetica: Type 1 · not embedded, standard font · page 1')
  })

  it('refuses what it cannot read, in words', async () => {
    await expect(inspectPdfContents(new File(['junk'], 'bad.pdf'))).rejects.toThrow(
      'bad.pdf could not be read as a PDF',
    )
    const { encryptPdf } = await import('../core/qpdf')
    const doc = await PDFDocument.create()
    doc.addPage()
    const locked = await encryptPdf(await toFile(doc), {
      userPassword: 'open',
      allowPrinting: true,
      allowCopying: true,
      allowModifying: true,
    })
    await expect(inspectPdfContents(locked.file)).rejects.toThrow(/password protected.*Decrypt/)
  })

  it('does not hang on a page tree that loops', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const kids = page.node.Parent()!.lookup(PDFName.of('Kids')) as PDFArray
    const bytes = await (async () => {
      const root = doc.catalog.get(PDFName.of('Pages'))!
      kids.push(root)
      const { PDFWriter } = await import('pdf-lib')
      return PDFWriter.forContext(doc.context, 50).serializeToBuffer()
    })()
    await expect(inspectPdfContents(new File([bytes as BlobPart], 'loop.pdf'))).rejects.toThrow(
      'loop.pdf',
    )
  })
})
