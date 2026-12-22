export type ColumnType = 'text' | 'number' | 'boolean'

const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?$/
const BOOLEAN = /^(true|false)$/i

/**
 * More digits than this and programs reading the JSON would round the number;
 * long codes and card numbers look like this too.
 */
const SAFE_DIGITS = 15

function isSafeNumber(cell: string): boolean {
  return NUMBER.test(cell) && cell.replace(/\D/g, '').length <= SAFE_DIGITS
}

/**
 * A column has a type only when every filled cell in it agrees. One 00123
 * among the postcodes keeps all of them text, so a column never mixes the two.
 */
export function columnTypes(rows: string[][], width: number): ColumnType[] {
  return Array.from({ length: width }, (_, i) => {
    let type: ColumnType | undefined
    for (const row of rows) {
      const cell = row[i]
      if (!cell) continue
      const own = isSafeNumber(cell) ? 'number' : BOOLEAN.test(cell) ? 'boolean' : 'text'
      if (own === 'text' || (type && type !== own)) return 'text'
      type = own
    }
    return type ?? 'text'
  })
}
