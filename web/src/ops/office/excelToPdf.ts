import type { OutputFile, Progress } from '../types'
import { baseName } from '../names'
import { pdfLib, savePdf } from '../pdf/core/load'
import { openFaces, type Face } from '../pdf/core/shape/faces'
import { groups, hasHindi, keepDrawable, leftOut } from '../pdf/core/shape/letters'
import { embedFont, mmToPt, type FontFamily } from '../pdf/core/stamp'
import { parseCsv, type Delimiter } from './csv'
import { LegacyExcelError, readWorkbook, type CellValue, type Sheet } from './xlsx'

/** A spreadsheet drawn as a plain table: no formulas, no colours, no charts. */

const SIZES = {
  a4: [595.28, 841.89] as [number, number],
  letter: [612, 792] as [number, number],
}

export interface ExcelToPdfParams {
  pageSize: 'a4' | 'letter'
  landscape: boolean
  family: FontFamily
  size: number
  marginMm: number
  /** treat the first row as a header: bold, ruled, repeated on every page */
  headerRow: boolean
  /** draw the grid lines */
  gridLines: boolean
}

export function cellToText(value: CellValue): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)))
  }
  return value
}

/** The width of each column's widest cell. */
export function naturalWidths(
  rows: string[][],
  font: Pick<Face, 'widthOfTextAtSize'>,
  size: number,
  padding: number,
): number[] {
  const count = rows.reduce((most, row) => Math.max(most, row.length), 0)
  const natural = new Array<number>(count).fill(0)
  for (const row of rows) {
    row.forEach((cell, i) => {
      const width = font.widthOfTextAtSize(cell.slice(0, 120), size) + padding * 2
      if (width > natural[i]) natural[i] = width
    })
  }
  return natural
}

/** The least a column can do with, in type sizes: a few letters and the space around them. */
const LEAST = 3.4
/** What it gets at most once there are further pages anyway, so that it can be read. */
const ROOMY = 14

/**
 * Which columns go on one page, as first and one past the last. When there are
 * more than the page has room for, the rest go on over further pages; squeezed
 * together, they would be printed on top of each other.
 */
export function columnPages(
  natural: number[],
  size: number,
  available: number,
): [number, number][] {
  const squeezed = natural.reduce((sum, width) => sum + Math.min(width, size * LEAST), 0)
  if (squeezed <= available) return [[0, natural.length]]
  const pages: [number, number][] = []
  let from = 0
  let used = 0
  natural.forEach((width, i) => {
    const wanted = Math.min(width, size * ROOMY)
    if (i > from && used + wanted > available) {
      pages.push([from, i])
      from = i
      used = 0
    }
    used += wanted
  })
  pages.push([from, natural.length])
  return pages
}

/** Column widths from the widest cell in each column, then squeezed to fit the page. */
export function columnWidths(
  rows: string[][],
  font: Pick<Face, 'widthOfTextAtSize'>,
  size: number,
  available: number,
  padding: number,
): number[] {
  const natural = naturalWidths(rows, font, size, padding)
  const count = natural.length
  if (!count) return []

  const total = natural.reduce((sum, width) => sum + width, 0)
  if (total <= available) return natural

  // one common cap, as high as the page allows: every column narrower than it
  // keeps its full width, so a column of short numbers is never cut to make
  // room, and only the widest columns are clipped, all to the same width
  const sorted = [...natural].sort((a, b) => a - b)
  let used = 0
  let cap = available / count
  for (const [i, width] of sorted.entries()) {
    const rest = count - i
    const share = (available - used) / rest
    if (width > share) {
      cap = share
      break
    }
    used += width
  }
  return natural.map((width) => Math.min(width, cap))
}

/** Cuts text to what fits, ending in an ellipsis when something was dropped. */
export function clip(
  text: string,
  font: Pick<Face, 'widthOfTextAtSize'>,
  size: number,
  max: number,
): string {
  // a column sized to its text, less its padding, comes back a hair under the
  // text's own width in floating point; without the allowance every such cell
  // lost its last character to an ellipsis
  max += 0.01
  if (!text || font.widthOfTextAtSize(text, size) <= max) return text
  if (hasHindi(text)) {
    // never through the middle of a syllable
    const parts = groups(text)
    do parts.pop()
    while (parts.length > 1 && font.widthOfTextAtSize(`${parts.join('')}…`, size) > max)
    return `${parts.join('')}…`
  }
  let cut = text
  while (cut.length > 1 && font.widthOfTextAtSize(`${cut}…`, size) > max) {
    cut = cut.slice(0, -1)
  }
  return `${cut}…`
}

/**
 * Reads a spreadsheet by what it is, not by what it claims to be.
 *
 * The mime type cannot be trusted here: Windows labels a .csv as
 * `application/vnd.ms-excel` whenever Excel is installed, which is the same
 * label a real binary .xls carries. The first bytes settle it — a zip is an
 * .xlsx, an OLE header is the old binary format nothing here can read, and
 * anything else is text.
 */
export async function readSheets(file: File, delimiter?: Delimiter): Promise<Sheet[]> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04
  const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0

  if (isZip) return readWorkbook(file)
  if (isOle) throw new LegacyExcelError()

  // past this point the file is read as delimited text, which suits a CSV under
  // any name; a workbook name, or bytes no text file has, means it is not one
  const notSheet = new Error(
    `${file.name} is not a spreadsheet this can read. It may be damaged, or another kind of file renamed.`,
  )
  if (/\.(xlsx|xlsm|ods)$/i.test(file.name)) throw notSheet
  // a stray control byte is an export glitch the parser drops; a file made of
  // them (a photo, a PDF) is binary
  const sample = new Uint8Array(await file.slice(0, 4096).arrayBuffer())
  const control = sample.filter((b) => b < 9 || (b > 13 && b < 32)).length
  const magic = [
    [0xff, 0xd8, 0xff], // JPEG
    [0x89, 0x50, 0x4e, 0x47], // PNG
    [0x25, 0x50, 0x44, 0x46], // %PDF
    [0x47, 0x49, 0x46, 0x38], // GIF8
  ].some((sig) => sig.every((b, i) => sample[i] === b))
  // a ratio means little in a few dozen bytes, where two stray NULs are already 5%
  if (magic || (sample.length >= 256 && control / sample.length > 0.05)) throw notSheet
  return [parseCsv(await file.text(), file.name, delimiter)]
}

export async function excelToPdf(
  file: File,
  params: ExcelToPdfParams,
  onProgress?: Progress,
  delimiter?: Delimiter,
): Promise<OutputFile> {
  const sheets = await readSheets(file, delimiter)
  // a PDF holding only the file's name is not a result anyone wanted
  if (sheets.every((sheet) => !sheet.rows.length)) {
    throw new Error(`${file.name} has no rows to put in a table.`)
  }
  return sheetsToPdf(sheets, file, params, onProgress)
}

/**
 * The drawing half, taking sheets rather than a file so an OpenDocument
 * spreadsheet reaches the same table renderer without a second copy of it.
 */
export async function sheetsToPdf(
  sheets: Sheet[],
  source: { name: string; size: number },
  params: ExcelToPdfParams,
  onProgress?: Progress,
): Promise<OutputFile> {
  const { PDFDocument, rgb } = await pdfLib()
  const doc = await PDFDocument.create()

  const [shortSide, longSide] = SIZES[params.pageSize]
  const pageSize: [number, number] = params.landscape
    ? [longSide, shortSide]
    : [shortSide, longSide]
  const margin = mmToPt(params.marginMm)
  const available = pageSize[0] - margin * 2
  const padding = params.size * 0.4
  const lineHeight = params.size * 1.6
  const ink = rgb(0.1, 0.1, 0.1)
  const rule = rgb(0.75, 0.75, 0.75)

  let lost = ''
  const keep = (text: string) => keepDrawable(text, (signs) => (lost += signs))
  // a cell is drawn on one line, and the PDF fonts cannot encode a line break
  // or a tab, so a multi-line note or address reads with spaces instead
  const clean = (value: CellValue) =>
    keep(
      cellToText(value)
        .replace(/\s*[\r\n\t]+\s*/g, ' ')
        .trim(),
    )
  const tables = sheets.map((sheet) => ({
    title: keep(sheet.name),
    rows: sheet.rows.map((row) => row.map(clean)),
  }))
  const all = (rows: string[][]) => rows.map((row) => row.join('\n')).join('\n')
  const heads = params.headerRow ? 1 : 0
  const faces = await openFaces(doc, {
    regular: tables.map(({ rows }) => all(rows.slice(heads))).join('\n'),
    // with a header the columns are measured in bold, whatever is in them
    bold: tables.map(({ title, rows }) => `${title}\n${heads ? all(rows) : ''}`).join('\n'),
  })
  // text stands in the middle of its row, clear of the line below: Hindi has signs there
  const lift = params.size * 0.14
  const font = faces.of(await embedFont(doc, params.family, false))
  const bold = faces.of(await embedFont(doc, params.family, true), true)

  let pageCount = 0
  let continued = false

  const drawSheet = ({ title, rows }: { title: string; rows: string[][] }) => {
    if (!rows.length) rows.push([''])
    // measured in the bold face when there is a header: it is the wider of the
    // two, and measuring in the regular one clips every heading by a character
    const widths = columnWidths(
      rows,
      params.headerRow ? bold : font,
      params.size,
      available,
      padding,
    )
    const header = params.headerRow ? rows[0] : null
    const body = params.headerRow ? rows.slice(1) : rows

    let page = doc.addPage(pageSize)
    pageCount++
    let y = pageSize[1] - margin
    let opens = true

    const drawRow = (cells: string[], useBold: boolean) => {
      let x = margin
      cells.forEach((cell, i) => {
        const width = widths[i] ?? 0
        if (cell) {
          const face = useBold ? bold : font
          face.draw(page, clip(cell, face, params.size, width - padding * 2), {
            x: x + padding,
            y: y - params.size + lift,
            size: params.size,
            color: ink,
          })
        }
        if (params.gridLines && width) {
          page.drawLine({
            start: { x, y: y + params.size * 0.4 },
            end: { x, y: y - lineHeight + params.size * 0.4 },
            thickness: 0.4,
            color: rule,
          })
        }
        x += width
      })
      if (params.gridLines) {
        // close the row off on the right, then rule underneath it, and above
        // it when it is the first on its page
        page.drawLine({
          start: { x, y: y + params.size * 0.4 },
          end: { x, y: y - lineHeight + params.size * 0.4 },
          thickness: 0.4,
          color: rule,
        })
        for (const level of opens ? [y, y - lineHeight] : [y - lineHeight]) {
          page.drawLine({
            start: { x: margin, y: level + params.size * 0.4 },
            end: { x, y: level + params.size * 0.4 },
            thickness: 0.4,
            color: rule,
          })
        }
        opens = false
      }
      y -= lineHeight
    }

    if (title) {
      bold.draw(page, clip(title, bold, params.size + 2, available), {
        x: margin,
        y: y - params.size - 2,
        size: params.size + 2,
        color: ink,
      })
      y -= lineHeight * 1.6
    }
    if (header) drawRow(header, true)

    for (const row of body) {
      if (y - lineHeight < margin) {
        page = doc.addPage(pageSize)
        pageCount++
        y = pageSize[1] - margin
        opens = true
        if (header) drawRow(header, true)
      }
      drawRow(row, false)
    }
  }

  sheets.forEach((sheet, index) => {
    onProgress?.(index, sheets.length, `Drawing ${sheet.name}`)
    const { title, rows } = tables[index]
    const natural = naturalWidths(rows, params.headerRow ? bold : font, params.size, padding)
    const parts = columnPages(natural, params.size, available)
    if (parts.length > 1) continued = true
    for (const [from, to] of parts) {
      drawSheet(
        parts.length > 1
          ? {
              title: `${title} (columns ${from + 1} to ${to})`.trim(),
              rows: rows.map((row) => row.slice(from, to)),
            }
          : { title, rows },
      )
    }
  })
  faces.finish()

  return {
    file: await savePdf(doc, `${baseName(source.name)}.pdf`),
    sourceName: source.name,
    sourceSize: source.size,
    note: `${sheets.length} sheet${sheets.length === 1 ? '' : 's'} · ${pageCount} pp`,
    warning:
      [
        leftOut(lost),
        continued &&
          'There are more columns than fit across a page, so they go on over the pages after it. Smaller type or a page on its side holds more.',
      ]
        .filter(Boolean)
        .join(' ') || undefined,
  }
}
