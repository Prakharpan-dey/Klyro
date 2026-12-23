import { dateShape, formatExcelDate, type DateShape } from './excelDate'
import {
  elements,
  escapeXml,
  textRuns,
  unescapeXml,
  unzipParts,
  XML_HEADER,
  type ZipEntries,
  zipParts,
} from './ooxml'

/**
 * A small reader and writer for the spreadsheet half of Office Open XML.
 * The writer emits inline strings so no shared-string table is needed; the
 * reader understands what Excel, LibreOffice and Sheets actually produce.
 */

export type CellValue = string | number | null

export interface Sheet {
  name: string
  rows: CellValue[][]
  /** when reading: the sheet is hidden in Excel */
  hidden?: boolean
  /** when reading: formulas saved without their result, which come out empty */
  unsolved?: number
  /** when writing: how many decimals each column of numbers shows */
  decimals?: (number | undefined)[]
}

export class LegacyExcelError extends Error {
  constructor() {
    super('This is an old .xls file. Save it as .xlsx or .csv and try again.')
  }
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

/** "BC7" -> 54 (zero based column index) */
export function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref.toUpperCase())?.[0] ?? 'A'
  let index = 0
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64)
  return index - 1
}

/** 0 -> "A", 26 -> "AA" */
export function columnName(index: number): string {
  let name = ''
  let n = index + 1
  while (n > 0) {
    const remainder = (n - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    n = Math.floor((n - remainder) / 26)
  }
  return name
}

interface Formats {
  /** what each cell style says about dates, by the style's number */
  shapes: (DateShape | undefined)[]
  from1904: boolean
}

function readFormats(styles: string, workbook: string): Formats {
  const codes = new Map(
    elements(styles, 'numFmt').map((f) => [Number(f.attrs.numFmtId), f.attrs.formatCode ?? '']),
  )
  // cellStyleXfs lists named styles in the same way; cells point into cellXfs
  const cells = elements(styles, 'cellXfs')[0]?.inner ?? ''
  const shapes = elements(cells, 'xf').map((xf) => {
    const id = Number(xf.attrs.numFmtId ?? 0)
    return dateShape(id, codes.get(id))
  })
  const setting = elements(workbook, 'workbookPr')[0]?.attrs.date1904
  return { shapes, from1904: setting === '1' || setting === 'true' }
}

function cellText(
  inner: string,
  { t: type, s: style }: Record<string, string>,
  shared: string[],
  formats: Formats,
): CellValue {
  if (type === 'inlineStr') return textRuns(inner)
  const raw = elements(inner, 'v')[0]
  if (!raw) return type === 'str' ? textRuns(inner) : null
  const value = unescapeXml(raw.inner)
  if (type === 's') return shared[Number(value)] ?? ''
  if (type === 'str' || type === 'e') return value
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE'
  const number = Number(value)
  if (!Number.isFinite(number) || value.trim() === '') return value
  // longer than a number can hold exactly: the digits themselves are safer
  if (/^-?\d+$/.test(value) && !Number.isSafeInteger(number)) return value
  const shape = formats.shapes[Number(style ?? 0)]
  return (shape && formatExcelDate(number, shape, formats.from1904)) ?? number
}

function sheetRows(xml: string, shared: string[], formats: Formats): CellValue[][] {
  const rows: CellValue[][] = []

  for (const row of elements(xml, 'row')) {
    const cells: CellValue[] = []
    let next = 0
    for (const cell of elements(row.inner, 'c')) {
      const at = cell.attrs.r ? columnIndex(cell.attrs.r) : next
      while (cells.length < at) cells.push(null)
      cells[at] = cellText(cell.inner, cell.attrs, shared, formats)
      next = at + 1
    }
    const at = row.attrs.r ? Number(row.attrs.r) - 1 : rows.length
    while (rows.length < at) rows.push([])
    rows[at] = cells
  }

  // drop trailing empties that only exist because Excel wrote a style there
  while (rows.length && rows.at(-1)?.every((cell) => cell === null || cell === '')) rows.pop()
  return rows
}

export async function readWorkbook(file: File): Promise<Sheet[]> {
  const parts = await unzipParts(file)
  const workbook = parts.get('xl/workbook.xml')
  if (!workbook) throw new Error('This does not look like an .xlsx workbook')

  const rels = new Map<string, string>()
  for (const rel of elements(parts.get('xl/_rels/workbook.xml.rels') ?? '', 'Relationship')) {
    const target = rel.attrs.Target ?? ''
    rels.set(rel.attrs.Id ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`)
  }

  const shared = elements(parts.get('xl/sharedStrings.xml') ?? '', 'si').map((si) =>
    textRuns(si.inner),
  )

  const formats = readFormats(parts.get('xl/styles.xml') ?? '', workbook)

  const sheets: Sheet[] = []
  elements(workbook, 'sheet').forEach((sheet, index) => {
    const id = sheet.attrs['r:id'] ?? sheet.attrs.id ?? ''
    const path = rels.get(id) ?? `xl/worksheets/sheet${index + 1}.xml`
    const xml = parts.get(path.replace(/^xl\/\.\.\//, ''))
    if (!xml) return
    const unsolved = elements(xml, 'c').filter(
      // t="str" with nothing in it is a formula whose result is empty text
      ({ attrs, inner }) =>
        /<f[\s>/]/.test(inner) && !/<v[^>]*>[^<]|<is[\s>]/.test(inner) && attrs.t !== 'str',
    ).length
    sheets.push({
      name: sheet.attrs.name || `Sheet ${index + 1}`,
      rows: sheetRows(xml, shared, formats),
      ...(/hidden/i.test(sheet.attrs.state ?? '') && { hidden: true }),
      ...(unsolved > 0 && { unsolved }),
    })
  })

  if (!sheets.length) throw new Error('This workbook has no readable sheets')
  return sheets
}

function cellXml(value: CellValue, ref: string, style: number): string {
  if (value === null || value === '') return ''
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${value}</v></c>`
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`
}

/** The sheet as bytes: a long one is more text than a single string can hold. */
async function sheetXml({ rows, decimals = [] }: Sheet): Promise<Uint8Array> {
  const columns: string[] = []
  const parts = [`${XML_HEADER}<worksheet xmlns="${MAIN}"><sheetData>`]
  for (const [r, row] of rows.entries()) {
    let cells = ''
    for (const [c, cell] of row.entries()) {
      columns[c] ??= columnName(c)
      cells += cellXml(cell, `${columns[c]}${r + 1}`, decimals[c] ?? 0)
    }
    parts.push(cells ? `<row r="${r + 1}">${cells}</row>` : `<row r="${r + 1}"/>`)
  }
  parts.push('</sheetData></worksheet>')
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

/** Style n shows n decimals, so 1.50 does not turn into 1.5; style 0 is the default. */
function stylesXml(most: number): string {
  const formats: string[] = []
  const cells = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']
  for (let n = 1; n <= most; n++) {
    formats.push(`<numFmt numFmtId="${163 + n}" formatCode="0.${'0'.repeat(n)}"/>`)
    cells.push(
      `<xf numFmtId="${163 + n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    )
  }
  return `${XML_HEADER}<styleSheet xmlns="${MAIN}"><numFmts count="${most}">${formats.join('')}</numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cells.length}">${cells.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
}

export async function writeWorkbook(sheets: Sheet[]): Promise<Uint8Array> {
  const used = new Set<string>()
  const names = sheets.map((sheet, index) => {
    // Excel rejects these characters, an apostrophe at either end, and any name
    // over 31 characters
    const wanted =
      sheet.name
        .replace(/[\\/?*[\]:]/g, ' ')
        .slice(0, 31)
        .replace(/^'+|'+$/g, '') || `Sheet ${index + 1}`
    let name = wanted
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      name = `${wanted.slice(0, 30 - String(n).length)} ${n}`
    }
    used.add(name.toLowerCase())
    return name
  })

  const places = Math.max(0, ...sheets.flatMap((sheet) => sheet.decimals ?? []).map((n) => n ?? 0))
  const styled = places > 0

  const parts: ZipEntries = {
    '[Content_Types].xml': `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join(
        '',
      )}${styled ? '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' : ''}</Types>`,
    '_rels/.rels': `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML_HEADER}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names
      .map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join(
        '',
      )}${styled ? `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/>` : ''}</Relationships>`,
  }

  if (styled) parts['xl/styles.xml'] = stylesXml(places)
  for (const [i, sheet] of sheets.entries()) {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = await sheetXml(sheet)
  }

  return zipParts(parts)
}
