import { findElement, isHidden, type HtmlElement, type HtmlNode } from './read'

/** A cell of a table that takes no room of its own: the rest of a wide one. */
export const EMPTY: HtmlElement = { tag: 'td', attrs: {}, children: [] }

const MOST_COLUMNS = 200
const span = (cell: HtmlElement, name: string, most: number) =>
  Math.min(most, Math.max(1, Number.parseInt(cell.attrs[name] ?? '1', 10) || 1))

/**
 * The cells of a table, row by row and all rows alike. A cell that is several
 * rows high is there in each of them, or the ones beside it would slip to the left.
 */
export function gridOf(table: HtmlElement): {
  rows: HtmlElement[][]
  /** what stands above the table: its caption, and words that belong in no cell */
  above: HtmlNode[]
} {
  const lines: HtmlElement[] = []
  const stray: HtmlNode[] = []
  const gather = (nodes: HtmlNode[]) => {
    for (const each of nodes) {
      if (typeof each === 'string') {
        if (each.trim()) stray.push(each)
      } else if (isHidden(each) || each.tag === 'colgroup' || each.tag === 'col') continue
      else if (each.tag === 'tr') lines.push(each)
      else if (/^t(?:body|head|foot)$/.test(each.tag)) gather(each.children)
      // browsers show anything else above the table, so it is not lost here either
      else stray.push(each)
    }
  }
  gather(table.children)

  const rows: HtmlElement[][] = []
  /** cells from above that still reach down, by column */
  let above: ({ cell: HtmlElement; left: number } | undefined)[] = []
  for (const line of lines) {
    const row: HtmlElement[] = []
    const next: typeof above = []
    const carry = () => {
      for (let held = above[row.length]; held; held = above[row.length]) {
        if (held.left > 1) next[row.length] = { cell: held.cell, left: held.left - 1 }
        row.push(held.cell)
      }
    }
    for (const cell of line.children) {
      if (typeof cell === 'string' || (cell.tag !== 'td' && cell.tag !== 'th')) {
        if (typeof cell !== 'string' || cell.trim()) stray.push(cell)
        continue
      }
      if (isHidden(cell)) continue
      carry()
      const down = span(cell, 'rowspan', 5000)
      for (let i = 0; i < span(cell, 'colspan', 50) && row.length < MOST_COLUMNS; i++) {
        const part = i ? EMPTY : cell
        if (down > 1) next[row.length] = { cell: part, left: down - 1 }
        row.push(part)
      }
    }
    carry()
    if (row.length) rows.push(row)
    above = next
  }
  const width = Math.max(0, ...rows.map((row) => row.length))
  for (const row of rows) while (row.length < width) row.push(EMPTY)
  return { rows, above: stray }
}

/** Tables were long used to put a page in order; those are no tables to a reader. */
export function isLayout(table: HtmlElement, rows: HtmlElement[][]): boolean {
  return (
    (rows[0]?.length ?? 0) < 2 ||
    /^(?:presentation|none)$/.test(table.attrs.role ?? '') ||
    rows.some((row) =>
      row.some((cell) => ['table', 'h1', 'h2', 'h3'].some((tag) => findElement(cell, tag))),
    )
  )
}
