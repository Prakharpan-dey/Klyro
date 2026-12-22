import { PDFDocument, PDFHexString, PDFName, PDFString, type PDFObject } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it, vi } from 'vitest'
import { parseRows } from '@/ops/office/csv'

vi.mock('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url', async () => {
  const { createRequire } = await import('node:module')
  const resolve = createRequire(import.meta.url)
  return { default: resolve.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') }
})

const { csvCell, linksToCsv, readLinks, removeLinks, webAddresses } = await import('./links')
const { expandPdf } = await import('../core/qpdf')
const { bytesAsText } = await import('../secure/privacy')

/** Page 1 holds one link of each kind and a note; page 2 a web link and a form button. */
async function fixture() {
  const doc = await PDFDocument.create()
  const pages = [0, 1, 2].map(() => doc.addPage([200, 200]))
  const { context } = doc
  const annot = (subtype: string, entries: object) =>
    context.register(
      context.obj({ Type: 'Annot', Subtype: subtype, Rect: [0, 0, 50, 20], ...entries }),
    )
  const uri = (address: string) =>
    context.register(context.obj({ S: 'URI', URI: PDFString.of(address) }))
  const first: PDFObject[] = [
    annot('Link', { A: uri('https://example.com/one?a=1,2') }),
    annot('Link', { A: uri('mailto:sam@example.com') }),
    annot('Text', { Contents: PDFString.of('STAYS') }),
    annot('Link', { Dest: [pages[2].ref, 'Fit'] }),
    annot('Link', { A: { S: 'GoTo', D: PDFString.of('chapter') } }),
    annot('Link', { A: { S: 'JavaScript', JS: PDFString.of('app.alert(1)') } }),
    annot('Link', { A: { S: 'Launch', F: PDFString.of('run.exe') } }),
    annot('Link', { A: uri('tel:+100') }),
  ]
  pages[0].node.set(PDFName.of('Annots'), context.obj(first))
  pages[1].node.set(
    PDFName.of('Annots'),
    context.obj([
      annot('Link', { A: uri('www.example.org') }),
      annot('Widget', { A: uri('https://button.example/') }),
      annot('Widget', { A: { S: 'ResetForm' } }),
    ]),
  )
  doc.catalog.set(
    PDFName.of('Names'),
    context.obj({ Dests: { Names: [PDFString.of('chapter'), [pages[1].ref, 'Fit']] } }),
  )
  return new File([(await doc.save()) as BlobPart], 'links.pdf', { type: 'application/pdf' })
}
const pdfjsLinks = async (file: File) => {
  const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: { page: number; url?: string; dest?: unknown; subtype: string }[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    for (const a of await (await pdf.getPage(i)).getAnnotations()) out.push({ page: i, ...a })
  }
  await pdf.loadingTask.destroy()
  return out
}
const searchable = async (file: File) =>
  bytesAsText(new Uint8Array(await (await expandPdf(file)).file.arrayBuffer()))

describe('reading links', () => {
  it('finds each with its page, kind and target', async () => {
    expect(await readLinks(await fixture())).toEqual([
      { page: 0, kind: 'web', address: 'https://example.com/one?a=1,2', target: undefined },
      { page: 0, kind: 'email', address: 'mailto:sam@example.com', target: undefined },
      { page: 0, kind: 'page', address: '', target: 2 },
      { page: 0, kind: 'page', address: '', target: 1 },
      { page: 0, kind: 'other', address: 'Runs a script', target: undefined },
      { page: 0, kind: 'other', address: 'Opens a file: run.exe', target: undefined },
      { page: 0, kind: 'other', address: 'tel:+100', target: undefined },
      { page: 1, kind: 'web', address: 'www.example.org', target: undefined },
      { page: 1, kind: 'web', address: 'https://button.example/', target: undefined },
    ])
  })

  it('agrees with another reader', async () => {
    const file = await fixture()
    const seen = (await pdfjsLinks(file)).filter((a) => a.url?.startsWith('https'))
    const ours = (await readLinks(file)).filter((l) => l.address.includes('example.com/one'))
    expect(ours.map((l) => [l.page + 1, l.address])).toEqual(seen.map((a) => [a.page, a.url]))
  })

  it('shows hidden characters in an address instead of obeying them', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage()
    const URI = PDFHexString.fromText('https://a.example/\u202Egpj.exe')
    page.node.set(
      PDFName.of('Annots'),
      doc.context.obj([{ Subtype: 'Link', Rect: [0, 0, 1, 1], A: { S: 'URI', URI } }]),
    )
    const [link] = await readLinks(new File([(await doc.save()) as BlobPart], 'x.pdf'))
    expect(link.address).toBe('https://a.example/%E2%80%AEgpj.exe')
  })

  it('collects each web address once', async () => {
    const links = await readLinks(await fixture())
    expect(webAddresses([...links, ...links])).toEqual([
      'https://example.com/one?a=1,2',
      'www.example.org',
      'https://button.example/',
    ])
  })
})

describe('links as CSV', () => {
  it('puts several files in one table that reads back the same', async () => {
    const links = await readLinks(await fixture())
    const csv = linksToCsv([
      { name: 'a, "b".pdf', links: links.slice(0, 3) },
      { name: 'c.pdf', links: links.slice(7, 8) },
    ])
    expect(parseRows(csv.replace(/^\uFEFF/, ''), ',')).toEqual([
      ['File', 'Page', 'Type', 'Address', 'Opens page'],
      ['a, "b".pdf', '1', 'Web', 'https://example.com/one?a=1,2', ''],
      ['a, "b".pdf', '1', 'Email', 'mailto:sam@example.com', ''],
      ['a, "b".pdf', '1', 'Page', '', '3'],
      ['c.pdf', '2', 'Web', 'www.example.org', ''],
    ])
  })

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', ' =1+1', '\t=1', '＝1'])(
    'keeps %j from running as a formula',
    (value) => {
      expect(parseRows(csvCell(value), ',')[0][0]).toBe(`'${value}`)
    },
  )
})

describe('removing links', () => {
  it('takes them all out, addresses included, and leaves notes and buttons', async () => {
    const out = await removeLinks(await fixture(), 'all')
    expect(out.warning).toBeUndefined()
    expect(out.note).toBe('9 links removed')
    expect(await readLinks(out.file)).toEqual([])
    const left = await pdfjsLinks(out.file)
    expect(left.map((a) => a.subtype)).toEqual(['Text', 'Widget', 'Widget'])
    expect(left.some((a) => a.url)).toBe(false)
    const text = await searchable(out.file)
    expect(text).toContain('STAYS')
    expect(text).not.toMatch(/example\.(com|org)|button\.example|app\.alert|run\.exe/)
  })

  it('can take out only the web ones', async () => {
    const out = await removeLinks(await fixture(), 'web')
    const kinds = (await readLinks(out.file)).map((l) => l.kind)
    expect(kinds).toEqual(['email', 'page', 'page', 'other', 'other', 'other'])
    const text = await searchable(out.file)
    expect(text).not.toMatch(/https:|www\./)
    expect(text).toContain('mailto:sam@example.com')
    await expect(removeLinks(out.file, 'web')).rejects.toThrow('no web links')
  })
})
