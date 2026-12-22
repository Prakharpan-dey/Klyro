import { JsonError, parseJson, type Json, type JsonText } from './parse'

/**
 * Reads JSON, or JSON Lines: one value on every line, the way logs and large
 * exports are written. Which of the two it is shows only by trying.
 */
export function parseJsonOrLines(text: string): JsonText & { lines: boolean } {
  try {
    return { ...parseJson(text), lines: false }
  } catch (whole) {
    const rows = text.split(/\r\n|\n|\r/)
    const first = rows.findIndex((row) => row.trim())
    const more = rows.some((row, i) => i > first && row.trim())
    if (first < 0 || !more) throw whole
    try {
      parseJson(rows[first])
    } catch {
      // not even the first line stands alone, so the mistake is the first one found
      throw whole
    }
    return { ...parseLines(rows), lines: true }
  }
}

function parseLines(rows: string[]): JsonText {
  const value: Json[] = []
  const repeats: JsonText['repeats'] = []
  for (const [i, row] of rows.entries()) {
    if (!row.trim()) continue
    try {
      const read = parseJson(row)
      value.push(read.value)
      for (const repeat of read.repeats) repeats.push({ ...repeat, line: i + 1 })
    } catch (err) {
      if (!(err instanceof JsonError)) throw err
      throw new JsonError(err.problem, { line: i + 1, column: err.column })
    }
  }
  return { value, repeats }
}
