import type { OutlineNode } from '@/ops/pdf/core/outline'

/**
 * Bookmark editing as plain functions.
 *
 * The tree is kept as a flat list with depths while it is edited: a bookmark
 * and everything nested in it is then one unbroken run of rows, and each move
 * is a matter of lifting that run and putting it down elsewhere. Every function
 * returns a new list, or the same one when the move is not possible.
 */
export interface Row {
  id: number
  title: string
  /** as typed, counted from 1; empty for a bookmark that opens no page here */
  page: string
  depth: number
  closed?: boolean
  original?: OutlineNode['original']
}

export type Move = 'up' | 'down' | 'in' | 'out'

export function toRows(tree: OutlineNode[]): Row[] {
  const rows: Row[] = []
  const walk = (nodes: OutlineNode[], depth: number) => {
    for (const { title, page, closed, original, children } of nodes) {
      rows.push({
        id: rows.length + 1,
        title,
        page: page === null ? '' : String(page + 1),
        depth,
        closed,
        original,
      })
      walk(children, depth + 1)
    }
  }
  walk(tree, 0)
  return rows
}

export function toTree(rows: Row[]): OutlineNode[] {
  const root: OutlineNode[] = []
  const open: OutlineNode[][] = [root]
  for (const row of rows) {
    const node: OutlineNode = {
      title: row.title.trim(),
      page: row.page.trim() ? Number(row.page) - 1 : null,
      children: [],
      closed: row.closed,
      original: row.original,
    }
    open.length = row.depth + 1
    open[row.depth].push(node)
    open.push(node.children)
  }
  return root
}

/** First index after the row and everything nested in it. */
export function endOf(rows: Row[], index: number): number {
  let end = index + 1
  while (end < rows.length && rows[end].depth > rows[index].depth) end++
  return end
}

function previousSibling(rows: Row[], index: number): number {
  let i = index - 1
  while (i >= 0 && rows[i].depth > rows[index].depth) i--
  return i >= 0 && rows[i].depth === rows[index].depth ? i : -1
}

/** Which moves would change anything, so the buttons can say so beforehand. */
export function movesFor(rows: Row[], index: number): Record<Move, boolean> {
  const hasPrevious = previousSibling(rows, index) >= 0
  return {
    up: hasPrevious,
    down: rows[endOf(rows, index)]?.depth === rows[index].depth,
    in: hasPrevious,
    out: rows[index].depth > 0,
  }
}

const shift = (rows: Row[], by: number) => rows.map((r) => ({ ...r, depth: r.depth + by }))

/**
 * Up and down swap a bookmark with its neighbour on the same level. In makes it
 * the last one inside the bookmark above; out puts it right after its parent.
 * Whatever is nested in it comes along.
 */
export function moveRow(rows: Row[], id: number, move: Move): Row[] {
  const start = rows.findIndex((r) => r.id === id)
  if (start < 0 || !movesFor(rows, start)[move]) return rows
  const end = endOf(rows, start)
  const block = rows.slice(start, end)

  if (move === 'up') {
    const at = previousSibling(rows, start)
    return [...rows.slice(0, at), ...block, ...rows.slice(at, start), ...rows.slice(end)]
  }
  if (move === 'down') {
    const after = endOf(rows, end)
    return [...rows.slice(0, start), ...rows.slice(end, after), ...block, ...rows.slice(after)]
  }
  if (move === 'in') return [...rows.slice(0, start), ...shift(block, 1), ...rows.slice(end)]

  let parentEnd = end
  while (parentEnd < rows.length && rows[parentEnd].depth >= rows[start].depth) parentEnd++
  return [
    ...rows.slice(0, start),
    ...rows.slice(end, parentEnd),
    ...shift(block, -1),
    ...rows.slice(parentEnd),
  ]
}

/** Deletes a bookmark together with everything nested in it. */
export function removeRow(rows: Row[], id: number): Row[] {
  const start = rows.findIndex((r) => r.id === id)
  return start < 0 ? rows : [...rows.slice(0, start), ...rows.slice(endOf(rows, start))]
}

/** Adds a bookmark after the given one, on its level, or at the very end. */
export function addRow(rows: Row[], row: { title: string; page: string }, afterId?: number) {
  const id = rows.reduce((max, r) => Math.max(max, r.id), 0) + 1
  const after = rows.findIndex((r) => r.id === afterId)
  const at = after < 0 ? rows.length : endOf(rows, after)
  const depth = after < 0 ? 0 : rows[after].depth
  return { id, rows: [...rows.slice(0, at), { ...row, id, depth }, ...rows.slice(at)] }
}

export function editRow(rows: Row[], id: number, change: Partial<Pick<Row, 'title' | 'page'>>) {
  return rows.map((r) => (r.id === id ? { ...r, ...change } : r))
}

/** True when the bookmark came from the file leading somewhere other than one of its pages. */
export function leadsElsewhere(row: Row): boolean {
  return Boolean(row.original && row.original.page === null)
}

export interface RowProblems {
  title?: string
  page?: string
}

export function checkRow(row: Row, pageCount: number): RowProblems {
  const problems: RowProblems = {}
  if (!row.title.trim()) problems.title = 'Needs a title'
  const page = row.page.trim()
  if (!page) {
    if (!leadsElsewhere(row)) problems.page = 'Needs a page number'
  } else if (!/^\d+$/.test(page) || Number(page) < 1 || Number(page) > pageCount) {
    problems.page = pageCount === 1 ? 'The only page is 1' : `Pages go from 1 to ${pageCount}`
  }
  return problems
}
