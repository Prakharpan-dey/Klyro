import { elements, liftOut, plainText, unzipParts } from './ooxml'
import type { Paragraph } from './layout'
import type { CellValue, Sheet } from './xlsx'

/**
 * A reader for OpenDocument text and spreadsheets.
 *
 * ODF is the same idea as Office Open XML — a zip of XML — so the zip and
 * scanning helpers in `ooxml.ts` carry straight over and no parser library is
 * needed. The two halves of this file feed different renderers: a document
 * becomes paragraphs for `paragraphsToPdf`, a spreadsheet becomes sheets for
 * the table renderer the Excel tool already uses.
 */

/** A cell or row can say it repeats; a run at the end of a row often claims hundreds. */
const MAX_REPEAT = 256

function repeatCount(raw: string | undefined): number {
  const n = Number(raw ?? '1')
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(Math.floor(n), MAX_REPEAT)
}

export async function readOdfContent(file: File): Promise<string> {
  const parts = await unzipParts(file)
  return parts.get('content.xml') ?? ''
}

/* ── text documents ────────────────────────────────────────────── */

function headingStyle(level: string | undefined): Paragraph['style'] {
  if (level === '1') return 'h1'
  if (level === '2') return 'h2'
  return 'h3'
}

export function readOdtParagraphs(contentXml: string): Paragraph[] {
  const body = liftOut(elements(contentXml, 'office:text')[0]?.inner ?? contentXml, {
    after: ['draw:text-box', 'text:note-body'],
    drop: ['office:annotation', 'text:tracked-changes', 'svg:title', 'svg:desc'],
    paragraph: ['text:p', 'text:h'],
  })
  const out: Paragraph[] = []

  // headings and paragraphs are separate elements, so the body is walked in
  // document order rather than element by element, or the headings would all
  // end up bunched at the top
  const ORDER = /<(\/?text:list-item|text:h|text:p)(\s[^>]*?)?(\/?)>/g
  let match: RegExpExecArray | null
  let bullet = false

  while ((match = ORDER.exec(body))) {
    const [whole, name, rawAttrs = '', selfClosing] = match
    if (selfClosing === '/') continue
    if (name.endsWith('list-item')) {
      bullet = !name.startsWith('/')
      continue
    }

    const from = match.index + whole.length
    const to = body.indexOf(`</${name}>`, from)
    if (to === -1) break
    ORDER.lastIndex = to

    const text = plainText(body.slice(from, to)).trim()
    if (!text) continue

    if (name === 'text:h') {
      const level = /text:outline-level="(\d+)"/.exec(rawAttrs)?.[1]
      out.push({ text, style: headingStyle(level) })
    } else {
      out.push({ text: bullet ? `• ${text}` : text, style: 'body' })
    }
    // an item has one bullet, however many paragraphs it holds
    bullet = false
  }

  return out
}

/* ── spreadsheets ──────────────────────────────────────────────── */

function cellValue(cell: { attrs: Record<string, string>; inner: string }): CellValue {
  const type = cell.attrs['office:value-type']
  if (type === 'float' || type === 'percentage' || type === 'currency') {
    const n = Number(cell.attrs['office:value'])
    if (Number.isFinite(n)) return n
  }
  // pressing Enter in a cell starts a new paragraph; joined bare, the last word
  // of one would run into the first of the next
  const text = plainText(cell.inner.replace(/<\/text:p>\s*<text:p\b/g, '</text:p>\n<text:p')).trim()
  return text || null
}

/** Drops the empty cells ODF pads every row out to. */
function trimRow(row: CellValue[]): CellValue[] {
  let end = row.length
  while (end > 0 && (row[end - 1] === null || row[end - 1] === '')) end--
  return row.slice(0, end)
}

export function readOdsSheets(contentXml: string): Sheet[] {
  const sheets: Sheet[] = []
  const content = liftOut(contentXml, { after: [], drop: ['office:annotation'], paragraph: [] })

  for (const table of elements(content, 'table:table')) {
    const rows: CellValue[][] = []

    for (const row of elements(table.inner, 'table:table-row')) {
      const cells: CellValue[] = []
      for (const cell of elements(row.inner, 'table:table-cell')) {
        const value = cellValue(cell)
        const repeat = repeatCount(cell.attrs['table:number-columns-repeated'])
        for (let i = 0; i < repeat; i++) cells.push(value)
      }

      const trimmed = trimRow(cells)
      const repeat = repeatCount(row.attrs['table:number-rows-repeated'])
      // a repeated empty row is padding, not data
      if (!trimmed.length && repeat > 1) continue
      for (let i = 0; i < repeat; i++) rows.push(trimmed)
    }

    while (rows.length && !rows[rows.length - 1].length) rows.pop()
    sheets.push({ name: table.attrs['table:name'] ?? `Sheet ${sheets.length + 1}`, rows })
  }

  return sheets
}
