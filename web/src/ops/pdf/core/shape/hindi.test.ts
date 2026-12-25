import {
  PDFDocument,
  PDFFont,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
  degrees,
} from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markdownToPdf } from '@/ops/office/markdownToPdf'
import { sheetsToPdf } from '@/ops/office/excelToPdf'
import { LAYOUT_DEFAULTS, paragraphsToPdf } from '@/ops/office/layout'
import { textToPdf } from '../../convert/textToPdf'
import { annotatePdf } from '../../stamps/annotate'
import { editPdf } from '../../stamps/edit'
import { deletePages } from '../pages'
import { stampText } from '../stamp'
import { extractPageItems, extractPageText } from '../text'
import { hindiFont } from './engine'
import { openFaces } from './faces'
import { filesFromDisk } from './fromDisk'

let fetched: string[]
beforeEach(() => {
  fetched = filesFromDisk()
})

const WORDS =
  'क्षेत्र श्रृंखला विद्यार्थी कर्तव्य ज्ञान रुपये हिन्दी द्वितीय चिट्ठी उद्देश्य राष्ट्रीय अँधेरा दुःख पढ़ाई फ़र्क़ क्‍ष गाऱ्हाणे मूर्ति कार्यक्रमों ऋषि रूप त्र्यम्बक ॐ १९४७ ₹'

async function read(file: Blob): Promise<string[]> {
  const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0 })
    .promise
  const pages: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent()
    pages.push(
      items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''),
    )
  }
  return pages
}
const flat = async (file: Blob) => (await read(file)).join('\n').replace(/\s+/g, ' ')
const blank = async (turn = 0) => {
  const doc = await PDFDocument.create()
  doc.addPage([600, 800]).setRotation(degrees(turn))
  return new File([(await doc.save()) as BlobPart], 'a.pdf', { type: 'application/pdf' })
}

describe('Hindi in a PDF', () => {
  it('has a drawing for every letter it lets through', async () => {
    const font = await hindiFont(false)
    const all = [
      [0x900, 0x97f],
      [0x1cd0, 0x1cf4],
      [0x1cf8, 0x1cf9],
      [0xa8e0, 0xa8ff],
      [0x20b9, 0x20b9],
    ].flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i))
    const missing = all.filter((code) =>
      font.shape(String.fromCodePoint(code)).some(({ parts }) => parts.some(({ id }) => id === 0)),
    )
    expect(missing.map((code) => code.toString(16))).toEqual([])
  })

  it('puts the sign spoken last in front, and joins letters', async () => {
    const font = await hindiFont(false)
    const [ki] = font.shape('कि')
    expect(ki.text).toBe('कि')
    expect(ki.parts).toHaveLength(2)
    // the letter itself comes second, and stands to the right
    expect(ki.parts[1].id).toBe(font.shape('क')[0].parts[0].id)
    expect(ki.parts[1].x).toBeGreaterThan(0)
    expect(font.shape('क्ष')[0].parts).toHaveLength(1)
  })

  it.each([false, true])('reads back as it was typed, bold: %s', async (bold) => {
    const out = await paragraphsToPdf(
      [{ text: `${WORDS} and English, ₹1,499.`, style: 'body', bold }],
      { name: 'a.docx', size: 1 },
      LAYOUT_DEFAULTS,
    )
    expect(await flat(out.file)).toBe(`${WORDS} and English, ₹1,499.`)
    expect(out.warning).toBeUndefined()
    expect(out.file.size).toBeLessThan(40_000)
  })

  it('names a font once on a page, however many words there are', async () => {
    const doc = await PDFDocument.create()
    const faces = await openFaces(doc, { regular: WORDS })
    const face = faces.of(await doc.embedFont(StandardFonts.Helvetica))
    const page = doc.addPage()
    face.draw(page, WORDS, { x: 0, y: 0, size: 10 })
    face.draw(page, WORDS, { x: 0, y: 50, size: 10, opacity: 0.5 })
    faces.finish()
    const { Font, ExtGState, XObject } = page.node.normalizedEntries()
    expect([Font, ExtGState, XObject].map((names) => names.keys().length)).toEqual([1, 1, 1])
  })

  it('loads nothing for text that needs nothing', async () => {
    const doc = await PDFDocument.create()
    const latin = await doc.embedFont(StandardFonts.Helvetica)
    const drawn = vi.spyOn(PDFFont.prototype, 'encodeText')
    const faces = await openFaces(doc, { regular: 'Plain', bold: 'Text' })
    const face = faces.of(latin)
    face.draw(doc.addPage(), 'Plain', { x: 0, y: 0, size: 10 })
    expect(face.widthOfTextAtSize('AVAV', 10)).toBe(latin.widthOfTextAtSize('AVAV', 10))
    faces.finish()
    expect(fetched).toEqual([])
    expect(drawn).toHaveBeenCalledWith('Plain')
    drawn.mockRestore()
  })
})

describe('reading it back in this app', () => {
  it.each([0, 90, 270])('keeps the spaces as they were on a page turned %i°', async (turn) => {
    const text = 'ज्ञान, शुल्क ₹5,000 (लगभग) Total 9 है।'
    const out = await editPdf(await blank(turn), [
      {
        id: 't',
        kind: 'text',
        page: 0,
        box: { x: 0.05, y: 0.1, w: 0.9, h: 0.1 },
        text,
        size: 12,
        font: 'times',
        bold: false,
        colour: '#000000',
      },
    ])
    const pdf = await getDocument({
      data: new Uint8Array(await out.file.arrayBuffer()),
      verbosity: 0,
    }).promise
    expect(await extractPageText(pdf, 0)).toBe(text)
    if (!turn) expect((await extractPageItems(pdf, 0)).map((piece) => piece.str)).toEqual([text])
  })
})

describe('a page that goes', () => {
  /** every meaning written down in the fonts of a file */
  async function meanings(file: Blob): Promise<string> {
    const doc = await PDFDocument.load(await file.arrayBuffer())
    let out = ''
    for (const [, object] of doc.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream)) continue
      const text = Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')
      for (const [, hex] of text.matchAll(/^<[0-9a-f]{4}> <([0-9a-f]+)>$/gm))
        out += hex.replace(/.{4}/g, (unit) => String.fromCharCode(parseInt(unit, 16)))
    }
    return out
  }

  it('takes the syllables only it used along', async () => {
    const out = await paragraphsToPdf(
      [
        { text: 'मृत्युंजय क्षीरसागर ९८७६', style: 'body' },
        { text: '', style: 'break' },
        { text: 'आम कमल', style: 'body' },
      ],
      { name: 'a.docx', size: 1 },
      LAYOUT_DEFAULTS,
    )
    expect(await meanings(out.file)).toContain('क्षी')
    const kept = await deletePages(out.file, [0])
    expect(new Set((await meanings(kept.file)).replace(/[\uffff ]/g, ''))).toEqual(new Set('आमकल'))
  })
})

describe('the tools that write it', () => {
  const page = { pageSize: 'a4', family: 'helvetica', size: 11, marginMm: 20 } as const

  it('text', async () => {
    const text = `${WORDS}\n\nTotal: ₹500`
    const out = await textToPdf({ ...page, text })
    expect(await flat(out.file)).toBe(`${WORDS} Total: ₹500`)
  })

  it('a word longer than its line is broken between syllables', async () => {
    const word = 'विद्यार्थी'.repeat(40)
    const out = await textToPdf({ ...page, text: word })
    const lines = (await read(out.file))[0].split('\n').filter(Boolean)
    expect(lines.length).toBeGreaterThan(2)
    expect(lines.join('')).toBe(word)
    // no line begins with a sign that belongs to the letter before it
    for (const line of lines) expect(line).toMatch(/^[\u0905-\u0939]/)
  })

  it('markdown, with headings, code, tables and entities', async () => {
    const text = `# हिन्दी शीर्षक\n\n**मोटा** और *तिरछा* &#2325;\n\n| नाम | मूल्य |\n|---|---|\n| सेब | ₹१२० |\n\n\`\`\`\nकोड = "हिन्दी"\n\`\`\``
    const out = await markdownToPdf({ text, name: 'a.md', size: 1 }, page)
    expect(await flat(out.file)).toBe('हिन्दी शीर्षक मोटा और तिरछा क नाम मूल्य सेब ₹१२० कोड = "हिन्दी"')
    expect(out.warning).toBeUndefined()
    expect((await PDFDocument.load(await out.file.arrayBuffer())).getTitle()).toBe('हिन्दी शीर्षक')
  })

  it('spreadsheets, clipped between syllables', async () => {
    const long = 'विद्यार्थी '.repeat(30).trim()
    const out = await sheetsToPdf(
      [
        {
          name: 'अंक',
          rows: [
            ['नाम', 'शुल्क', 'टिप्पणी'],
            ['प्रिया', '₹1,200', long],
          ],
        },
      ],
      { name: 'a.xlsx', size: 1 },
      { ...page, landscape: false, headerRow: true, gridLines: true },
    )
    const text = await flat(out.file)
    expect(text).toMatch(/^अंक नाम शुल्क टिप्पणी प्रिया ₹1,200 विद्यार्थी /)
    expect(text).toMatch(/(वि|द्या|र्थी| )…$/)
    expect(out.warning).toBeUndefined()
  })

  it.each([
    { tile: false, rotate: 45 },
    { tile: true, rotate: 30 },
  ])('watermarks %o', async (how) => {
    const out = await stampText(await blank(), {
      ...how,
      textFor: () => 'गोपनीय DRAFT',
      anchor: 'center',
      family: 'helvetica',
      bold: true,
      size: 40,
      marginMm: 10,
      opacity: 0.2,
      suffix: '-w',
    })
    const text = (await flat(out.file)).replace(/ /g, '')
    expect(text).toMatch(how.tile ? /(गोपनीयDRAFT.{0,4}){3,}/ : /^गोपनीयDRAFT$/)
  })

  it.each([0, 90, 180, 270])('typed onto a page turned %i°', async (turn) => {
    const out = await editPdf(await blank(turn), [
      {
        id: 't',
        kind: 'text',
        page: 0,
        box: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 },
        text: 'नाम: प्रकाश ₹५०',
        size: 14,
        font: 'times',
        bold: true,
        colour: '#aa0000',
      },
    ])
    expect((await flat(out.file)).replace(/ /g, '')).toBe('नाम:प्रकाश₹५०')
    expect(out.warning).toBeUndefined()
  })

  it('notes', async () => {
    const out = await annotatePdf(await blank(), {
      highlights: [],
      colour: 'yellow',
      note: 'जाँचा गया அ',
      noteSize: 12,
      notePages: [0],
      noteAnchor: 'top-right',
    })
    expect(await flat(out.file)).toContain('जाँचा गया')
    expect(out.warning).toMatch(/Tamil/)
  })
})
