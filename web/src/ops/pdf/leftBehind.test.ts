import { PDFDocument, PDFName, PDFRawStream, type PDFPage } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it, vi } from 'vitest'

/**
 * A page taken out of a PDF has to leave the file, not just the view. Links,
 * form fields and shared picture lists all lead from one page to another, and
 * each has been a way for a removed page to stay behind unseen.
 */

const PIXEL = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)

// the drawing half needs a browser; which pages end up in the file does not
vi.mock('pdfjs-dist', () => import('pdfjs-dist/legacy/build/pdf.mjs'))
vi.mock('./core/pdfjs', () => ({
  openPdf: async (file: File) =>
    getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise,
  closePdf: (doc: { loadingTask: { destroy: () => Promise<void> } }) => doc.loadingTask.destroy(),
  renderPage: async () => ({
    width: 200,
    height: 200,
    getContext: () => ({ fillRect: () => undefined }),
    toBlob: (done: (b: Blob) => void) => done(new Blob([PIXEL as BlobPart])),
  }),
}))

const { deletePages, extractGroups, rebuildPdf } = await import('./core/pages')
const { redactPdf } = await import('./secure/redact')

const SECRET = 'TopSecretWords'
const ANSWER = 'Answer4111'

const link = (doc: PDFDocument, from: PDFPage, extra: object) =>
  from.node.addAnnot(
    doc.context.register(
      doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 9, 9], ...extra }),
    ),
  )

/** Page 5 is the private one; everything in the file that can point at it does. */
async function entangled(): Promise<File> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 6; i++) {
    doc.addPage([200, 200 + i]).drawText(i === 4 ? SECRET : `ordinary ${i}`)
  }
  const [first, second, , , secret] = doc.getPages()
  const dest = [secret.ref, 'Fit']
  link(doc, first, { Dest: dest })
  link(doc, first, { Dest: [second.ref, 'Fit'] })
  link(doc, first, { A: { S: 'GoTo', D: dest } })
  link(doc, first, { A: { S: 'Named', N: 'NextPage', Next: { S: 'GoTo', D: dest } } })

  const form = doc.getForm()
  for (const [name, page, text] of [
    ['person.city', first, 'Pune'],
    ['person.card', secret, ANSWER],
  ] as const) {
    const field = form.createTextField(name)
    field.setText(text)
    field.addToPage(page, { x: 10, y: 50, width: 100, height: 20 })
  }
  return new File([(await doc.save()) as BlobPart], 'a.pdf', { type: 'application/pdf' })
}

/** Everything readable in the file: decoded streams, and every string and name. */
async function contentsOf(file: File) {
  const { decodePDFRawStream } = await import('pdf-lib')
  const doc = await PDFDocument.load(await file.arrayBuffer())
  const parts: string[] = []
  let pages = 0
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFRawStream) {
      try {
        parts.push(new TextDecoder('latin1').decode(decodePDFRawStream(object).decode()))
      } catch {
        // a picture; no words in it
      }
    } else parts.push(object.toString())
    const dict = object as { get?: (key: PDFName) => unknown }
    if (String(dict.get?.(PDFName.of('Type'))) === '/Page') pages++
  }
  const hex = (text: string) =>
    [...text].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  const wide = (text: string) =>
    [...text].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')
  const all = parts.join('\n')
  const holds = (text: string) =>
    all.includes(text) ||
    all.toLowerCase().includes(hex(text)) ||
    all.toLowerCase().includes(wide(text))
  return { shown: doc.getPageCount(), pages, holds }
}

describe('a page taken out', () => {
  it('is really in the file to begin with', async () => {
    const before = await contentsOf(await entangled())
    expect(before.holds(SECRET)).toBe(true)
    expect(before.holds(ANSWER)).toBe(true)
  })

  it.each([
    ['deleted', async (f: File) => deletePages(f, [4]), 5],
    ['not extracted', async (f: File) => (await extractGroups(f, [[0, 1]]))[0], 2],
    [
      'left out when organizing',
      async (f: File) => rebuildPdf(f, [{ index: 0, rotate: 90 }], '-x'),
      1,
    ],
    [
      'redacted',
      async (f: File) =>
        redactPdf(f, {
          boxes: [{ page: 4, x: 0, y: 0, w: 1, h: 1 }],
          terms: [],
          dpi: 72,
        }),
      6,
    ],
  ] as const)('leaves the file when it is %s', async (_, act, shown) => {
    const out = await contentsOf((await act(await entangled())).file)
    expect(out.shown).toBe(shown)
    expect(out.pages).toBe(shown)
    expect(out.holds(SECRET)).toBe(false)
    expect(out.holds(ANSWER)).toBe(false)
  })

  it('does not break the links and answers of the pages that stay', async () => {
    const { file } = await deletePages(await entangled(), [4])
    const pdf = await getDocument({ data: await file.arrayBuffer() }).promise
    const notes = await (await pdf.getPage(1)).getAnnotations()
    const jump = notes.find((n) => n.subtype === 'Link' && Array.isArray(n.dest))
    expect(await pdf.getPageIndex(jump!.dest[0])).toBe(1)
    expect(notes.find((n) => n.subtype === 'Widget')?.fieldValue).toBe('Pune')
    await pdf.loadingTask.destroy()
  })

  it('puts redacted pages back where they were', async () => {
    const { file } = await redactPdf(await entangled(), {
      boxes: [
        { page: 0, x: 0, y: 0, w: 0.1, h: 0.1 },
        { page: 4, x: 0, y: 0, w: 0.1, h: 0.1 },
      ],
      terms: [],
      dpi: 72,
    })
    const doc = await PDFDocument.load(await file.arrayBuffer())
    expect(doc.getPages().map((p) => p.getHeight())).toEqual([200, 201, 202, 203, 204, 205])
  })

  it('still turns pages in one go with the rest', async () => {
    const { file } = await rebuildPdf(
      await entangled(),
      [
        { index: 3, rotate: 90 },
        { index: 0, rotate: 0 },
      ],
      '-x',
    )
    const doc = await PDFDocument.load(await file.arrayBuffer())
    expect(doc.getPages().map((p) => [p.getHeight(), p.getRotation().angle])).toEqual([
      [203, 90],
      [200, 0],
    ])
  })
})
