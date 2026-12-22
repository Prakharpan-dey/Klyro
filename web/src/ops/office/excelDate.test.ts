import { describe, expect, it } from 'vitest'
import { dateShape, formatExcelDate } from './excelDate'
import { XML_HEADER, zipParts } from './ooxml'
import { readWorkbook } from './xlsx'

describe('dateShape', () => {
  it.each([
    ['dd/mm/yyyy', 'date'],
    ['mmm-yy', 'date'],
    ['[$-409]d mmmm yyyy;@', 'date'],
    ['h:mm AM/PM', 'time'],
    ['mm:ss', 'time'],
    ['yyyy-mm-dd hh:mm:ss', 'both'],
    ['[h]:mm:ss', 'length'],
    ['yyyy"年"m"月"d"日"', 'date'],
    ['0.00', undefined],
    ['General', undefined],
    ['0.00E+00', undefined],
    ['[Red]#,##0;[Blue]-#,##0', undefined],
    ['0" days"', undefined],
    ['#,##0\\ \\d', undefined],
    ['_($* #,##0.00_)', undefined],
  ])('reads %s as %s', (code, shape) => {
    expect(dateShape(170, code)).toBe(shape)
  })

  it('knows the built-in formats, which a file only names by number', () => {
    expect([0, 2, 14, 20, 22, 46, 49].map((id) => dateShape(id, undefined))).toEqual([
      undefined,
      undefined,
      'date',
      'time',
      'both',
      'length',
      undefined,
    ])
  })
})

describe('formatExcelDate', () => {
  it('counts from 1900, false leap day included, and from 1904', () => {
    expect(formatExcelDate(46378, 'date', false)).toBe('2026-12-22')
    expect([1, 59, 60, 61].map((n) => formatExcelDate(n, 'date', false))).toEqual([
      '1900-01-01',
      '1900-02-28',
      '1900-02-29',
      '1900-03-01',
    ])
    expect(formatExcelDate(46378 - 1462, 'date', true)).toBe('2026-12-22')
    expect(formatExcelDate(0, 'date', true)).toBe('1904-01-01')
  })

  it('writes times, and rounds away what a fraction cannot hold', () => {
    expect(formatExcelDate(0.604166666666667, 'time', false)).toBe('14:30')
    expect(formatExcelDate(46378.60434027778, 'both', false)).toBe('2026-12-22 14:30:15')
    expect(formatExcelDate(46377.99999999, 'both', false)).toBe('2026-12-22 00:00')
    expect(formatExcelDate(1.5, 'length', false)).toBe('36:00')
  })

  it('leaves numbers that are no date alone', () => {
    expect(formatExcelDate(-1, 'date', false)).toBeUndefined()
    expect(formatExcelDate(3e6, 'date', false)).toBeUndefined()
    expect(formatExcelDate(0, 'date', false)).toBeUndefined()
  })
})

describe('readWorkbook', () => {
  const book = async (setting: string) =>
    new File(
      [
        (await zipParts({
          'xl/workbook.xml': `${XML_HEADER}<workbook>${setting}<sheets><sheet name="S" sheetId="1"/></sheets></workbook>`,
          // the named styles come first and use a date; cells must not read those
          'xl/styles.xml': `${XML_HEADER}<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="2"/></cellXfs></styleSheet>`,
          'xl/worksheets/sheet1.xml': `${XML_HEADER}<worksheet><sheetData><row r="1"><c r="A1"><v>45200</v></c><c r="B1" s="1"><v>45200</v></c><c r="C1" s="2"><v>45200.5</v></c><c r="D1" s="3"><v>45200</v></c><c r="E1" s="1" t="str"><v>45200</v></c></row></sheetData></worksheet>`,
        })) as Uint8Array<ArrayBuffer>,
      ],
      'dates.xlsx',
    )

  it('turns only cells formatted as dates into dates', async () => {
    const [sheet] = await readWorkbook(await book(''))
    expect(sheet.rows).toEqual([[45200, '2023-10-01', '2023-10-01 12:00', 45200, '45200']])
  })

  it('follows a workbook that counts from 1904', async () => {
    const [sheet] = await readWorkbook(await book('<workbookPr date1904="1"/>'))
    expect(sheet.rows[0][1]).toBe('2027-10-02')
  })
})
