import { LegacyExcelError, readWorkbook, type CellValue, type Sheet } from '../../office/xlsx'

function cellText(cell: CellValue | undefined): string {
  if (cell === null || cell === undefined) return ''
  if (typeof cell === 'number') {
    // a stored 0.30000000000000004 is a 0.3 to Excel, which shows 15 digits
    return String(Number.isInteger(cell) ? cell : Number(cell.toPrecision(15)))
  }
  return cell
}

export async function openWorkbook(file: File): Promise<Sheet[]> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new LegacyExcelError()
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new Error(`${file.name} is not an Excel workbook, whatever its name says`)
  }
  return readWorkbook(file)
}

/** A sheet's cells as text, every row as wide as the widest. */
export function sheetToRows({ rows }: Sheet): string[][] {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0)
  // Array.from also reaches the gaps left where a row was never written
  return Array.from(rows, (row) => Array.from({ length: width }, (_, i) => cellText(row?.[i])))
}
