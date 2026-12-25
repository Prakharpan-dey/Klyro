import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { buildDocument, joinWrapped, type PdfToDocxParams } from './docx'
import { cellToText, clip, columnPages, columnWidths, excelToPdf } from './excelToPdf'
import { elements, escapeXml, textRuns, unescapeXml } from './ooxml'
import { columnStarts, groupRows, tableFromItems, toCell } from './pdfToXlsx'
import { columnIndex, columnName, readWorkbook, writeWorkbook, type Sheet } from './xlsx'

function asFile(bytes: Uint8Array, name: string) {
  return new File([bytes as BlobPart], name)
}

describe('xml helpers', () => {
  it('escapes and unescapes a round trip', () => {
    const raw = 'Marks & "grades" <9> ‘ok’'
    expect(unescapeXml(escapeXml(raw))).toBe(raw)
  })

  it('drops control characters XML cannot carry', () => {
    expect(escapeXml('a\x00b\x07c')).toBe('abc')
  })

  it('reads attributes and inner text, including self-closing tags', () => {
    const found = elements('<row r="1"><c r="A1"><v>7</v></c></row><row r="2"/>', 'row')
    expect(found).toHaveLength(2)
    expect(found[0].attrs.r).toBe('1')
    expect(found[1].inner).toBe('')
    expect(textRuns('<is><t>a</t><t> b</t></is>')).toBe('a b')
  })
})

describe('column names', () => {
  it('maps both ways', () => {
    expect(columnName(0)).toBe('A')
    expect(columnName(26)).toBe('AA')
    expect(columnName(701)).toBe('ZZ')
    for (const ref of ['A1', 'Z9', 'AA12', 'BC7']) {
      expect(columnName(columnIndex(ref))).toBe(/^[A-Z]+/.exec(ref)?.[0])
    }
  })
})

describe('workbook round trip', () => {
  const sheets: Sheet[] = [
    {
      name: 'Marks',
      rows: [
        ['Student', 'Score', 'Note'],
        ['Asha & co', 92.5, 'first <place>'],
        ['Ravi', -3, null],
      ],
    },
    { name: 'Empty', rows: [] },
  ]

  it('writes a workbook it can read back', async () => {
    const back = await readWorkbook(asFile(await writeWorkbook(sheets), 'marks.xlsx'))
    expect(back.map((sheet) => sheet.name)).toEqual(['Marks', 'Empty'])
    expect(back[0].rows[0]).toEqual(['Student', 'Score', 'Note'])
    expect(back[0].rows[1][1]).toBe(92.5)
    expect(back[0].rows[1][2]).toBe('first <place>')
    expect(back[0].rows[2][1]).toBe(-3)
  })

  it('keeps gaps in the middle of a row', async () => {
    const back = await readWorkbook(
      asFile(await writeWorkbook([{ name: 'S', rows: [['a', null, 'c']] }]), 'g.xlsx'),
    )
    expect(back[0].rows[0]).toEqual(['a', null, 'c'])
  })

  it('shortens and de-duplicates sheet names Excel would reject', async () => {
    const long = 'a'.repeat(40)
    const back = await readWorkbook(
      asFile(
        await writeWorkbook([
          { name: long, rows: [['x']] },
          { name: long, rows: [['y']] },
          { name: 'bad/name?', rows: [['z']] },
        ]),
        'names.xlsx',
      ),
    )
    const names = back.map((sheet) => sheet.name)
    expect(names[0]).toHaveLength(31)
    expect(new Set(names).size).toBe(3)
    expect(names[2]).not.toMatch(/[/?]/)
  })

  it('refuses a file that is not a workbook', async () => {
    await expect(readWorkbook(new File(['hello'], 'note.xlsx'))).rejects.toThrow()
  })
})

describe('docx document', () => {
  const params: PdfToDocxParams = { pageBreaks: true, pageHeadings: true, mergeWrapped: false }

  it('writes one paragraph per line and a break between pages', () => {
    const xml = buildDocument(['one\ntwo', 'three'], params)
    expect(elements(xml, 'w:p').length).toBeGreaterThanOrEqual(5)
    expect(xml).toContain('w:type="page"')
    expect(xml).toContain('Page 2')
    expect(xml).toContain('three')
  })

  it('escapes text that would break the XML', () => {
    const xml = buildDocument(['5 < 6 & "quoted"'], { ...params, pageHeadings: false })
    expect(xml).toContain('5 &lt; 6 &amp; &quot;quoted&quot;')
    expect(xml).not.toContain('< 6')
  })

  it('joins lines that were only wrapped', () => {
    const lines = joinWrapped([
      'The exam timetable for the winter semester is published',
      'on the department notice board.',
      'Next item.',
    ])
    expect(lines[0]).toContain('published on the department')
    expect(lines).toHaveLength(2)
  })
})

describe('table detection', () => {
  const items = [
    { str: 'Name', x: 50, y: 700, width: 30, height: 10 },
    { str: 'Score', x: 200, y: 700, width: 30, height: 10 },
    { str: 'Asha', x: 50, y: 680, width: 30, height: 10 },
    { str: '92', x: 200, y: 680, width: 20, height: 10 },
    { str: 'Ravi', x: 50, y: 660, width: 30, height: 10 },
    { str: '1,204.50', x: 200, y: 660, width: 40, height: 10 },
  ]

  it('groups runs on the same baseline, top of the page first', () => {
    const rows = groupRows(items)
    expect(rows).toHaveLength(3)
    expect(rows[0].map((item) => item.str)).toEqual(['Name', 'Score'])
    expect(rows[2][0].str).toBe('Ravi')
  })

  it('finds a column start per cluster of left edges', () => {
    expect(columnStarts(items, 12)).toEqual([50, 200])
  })

  it('builds a table with numbers parsed', () => {
    const table = tableFromItems(items, { fit: 'normal', sheetPerPage: true, parseNumbers: true })
    expect(table[0]).toEqual(['Name', 'Score'])
    expect(table[1]).toEqual(['Asha', 92])
    expect(table[2][1]).toBe(1204.5)
  })

  it('leaves values alone when number parsing is off', () => {
    const table = tableFromItems(items, { fit: 'normal', sheetPerPage: true, parseNumbers: false })
    expect(table[1][1]).toBe('92')
  })

  it('reads brackets as negative and keeps percentages as text', () => {
    expect(toCell('(45)', true)).toBe(-45)
    expect(toCell('12%', true)).toBe('12%')
    expect(toCell('N/A', true)).toBe('N/A')
  })
})

describe('excelToPdf', () => {
  it('draws every sheet and keeps the rows on paper', async () => {
    const workbook = await writeWorkbook([
      {
        name: 'One',
        rows: [['Head A', 'Head B'], ...Array.from({ length: 80 }, (_, i) => [`row ${i}`, i])],
      },
      { name: 'Two', rows: [['solo']] },
    ])
    const out = await excelToPdf(asFile(workbook, 'book.xlsx'), {
      pageSize: 'a4',
      landscape: false,
      family: 'helvetica',
      size: 9,
      marginMm: 15,
      headerRow: true,
      gridLines: true,
    })
    const doc = await PDFDocument.load(await out.file.arrayBuffer())
    expect(doc.getPageCount()).toBeGreaterThan(2)
    expect(out.file.name).toBe('book.pdf')
    expect(out.warning).toBeUndefined()
  })

  it('warns when characters fall outside the built-in fonts', async () => {
    const workbook = await writeWorkbook([{ name: 'Tamil', rows: [['வணக்கம்']] }])
    const out = await excelToPdf(asFile(workbook, 'hi.xlsx'), {
      pageSize: 'a4',
      landscape: true,
      family: 'times',
      size: 10,
      marginMm: 12,
      headerRow: false,
      gridLines: false,
    })
    expect(out.warning).toMatch(/Tamil/)
  })
})

describe('table layout helpers', () => {
  it('formats numbers without trailing noise', () => {
    expect(cellToText(12)).toBe('12')
    expect(cellToText(12.30004)).toBe('12.3')
    expect(cellToText(null)).toBe('')
  })

  it('never exceeds the page width', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const rows = [['short', 'a very very very long cell that will not fit anywhere at all']]
    const widths = columnWidths(rows, font, 10, 300, 4)
    expect(widths.reduce((sum, w) => sum + w, 0)).toBeLessThanOrEqual(300.01)
  })

  it('keeps short columns whole and clips only the widest', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Courier')
    const note = 'A very long note that could never fit on one line of the page at all'
    const rows = [
      ['259.5', '391', note],
      ['12', '7', 'short'],
    ]
    const widths = columnWidths(rows, font, 14, 200, 4)
    expect(widths[0]).toBeCloseTo(font.widthOfTextAtSize('259.5', 14) + 8)
    expect(widths[1]).toBeCloseTo(font.widthOfTextAtSize('391', 14) + 8)
    expect(widths.reduce((sum, w) => sum + w, 0)).toBeCloseTo(200)
  })

  it('puts columns that do not fit on further pages, each of them once', () => {
    expect(columnPages([50, 60, 70], 10, 400)).toEqual([[0, 3]])
    // a wide column can be clipped, down to a few letters
    expect(columnPages([900, 900, 900], 10, 110)).toEqual([[0, 3]])
    const pages = columnPages(new Array(30).fill(80), 14, 425)
    expect(pages.length).toBeGreaterThan(2)
    expect(
      pages.flatMap(([from, to]) => Array.from({ length: to - from }, (_, i) => from + i)),
    ).toEqual(Array.from({ length: 30 }, (_, i) => i))
    expect(columnPages([900], 72, 10)).toEqual([[0, 1]])
  })

  it('leaves text whole in a column sized to it', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Courier')
    const padding = 14 * 0.4
    const [width] = columnWidths([['259']], font, 14, 500, padding)
    expect(clip('259', font, 14, width - padding * 2)).toBe('259')
  })

  it('clips with an ellipsis', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont('Helvetica')
    const text = clip('a long piece of text', font, 10, 30)
    expect(text.endsWith('…')).toBe(true)
    expect(font.widthOfTextAtSize(text, 10)).toBeLessThanOrEqual(30)
  })
})
