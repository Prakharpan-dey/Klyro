import { amount, moment } from '../table/amount'
import type { NamedTable } from '../table/header'
import { kindOf, Sum, tidy, type ColumnKind } from '../table/profile'
import { cellOf, keyOf } from '../table/key'
import { columnAt } from '../table/view'

export type ChartKind = 'bar' | 'line' | 'area' | 'scatter' | 'pie'

export interface ChartOptions {
  kind: ChartKind
  /** along the bottom, or the slices; left out to choose one that suits */
  x?: string
  /** what is measured; left out to choose */
  y?: string[]
  /** rows with the same x become one */
  combine: 'sum' | 'average' | 'count'
}

export interface ChartData {
  kind: ChartKind
  xName: string
  xKind: 'text' | 'number' | 'date'
  labels: string[]
  /** where each label stands, when they are numbers or dates */
  positions?: number[]
  series: { name: string; values: (number | null)[] }[]
  notes: string[]
}

/** Colours that stay apart for every reader run out at eight, and sooner for loose dots. */
export const MAX_SERIES: Record<ChartKind, number> = {
  bar: 8,
  line: 8,
  area: 8,
  scatter: 3,
  pie: 1,
}
const MAX_BARS = 40
const MAX_SLICES = 6
const MAX_POINTS = 4000

export interface ColumnInfo {
  name: string
  kind: ColumnKind
}

function* cellsOf(rows: string[][], at: number) {
  for (const row of rows) yield row[at] ?? ''
}

export function describeColumns({ names, rows }: NamedTable): ColumnInfo[] {
  return names.map((name, at) => ({ name, kind: kindOf(cellsOf(rows, at)) }))
}

/** Numbers by their digits only; nobody wants their sum. */
const CODE = /(^|[\s_-])(id|no|nr|number|index|code|year|zip|pin|postcode|phone|mobile)$/i

/** The columns to start from: names or dates along the bottom, numbers up the side. */
function choose(columns: ColumnInfo[], options: ChartOptions): { x: string; y: string[] } {
  const numbers = columns.filter(({ kind }) => kind === 'number')
  const other = columns.find(({ kind }) => kind !== 'number' && kind !== 'empty')
  const x =
    options.x ??
    (options.kind === 'scatter' ? numbers[0]?.name : (other ?? columns[0])?.name) ??
    columns[0].name
  const measures = numbers.filter(({ name }) => name !== x)
  const best = measures.find(({ name }) => !CODE.test(name)) ?? measures[0]
  const y = options.y ?? (best ? [best.name] : [])
  return { x, y: y.slice(0, MAX_SERIES[options.kind]) }
}

export function chartData(
  table: NamedTable,
  columns: ColumnInfo[],
  options: ChartOptions,
): ChartData & { x: string; y: string[] } {
  const { kind, combine } = options
  const { x, y } = choose(columns, options)
  const counting = combine === 'count' && kind !== 'scatter'
  if (!y.length && !counting) {
    throw new Error(
      kind === 'scatter'
        ? 'Dots need two columns of numbers: one along the bottom and one to measure'
        : 'Pick a column of numbers to draw, or count the rows instead',
    )
  }
  const notes: string[] = []
  if (options.y && options.y.length > y.length) {
    notes.push(
      `Only ${y.join(', ')} ${y.length === 1 ? 'is' : 'are'} drawn; more would be hard to tell apart in this kind of chart.`,
    )
  }
  const xAt = columnAt(table.names, x)
  const yAt = counting ? [] : y.map((name) => columnAt(table.names, name))
  const seriesNames = counting ? ['Rows'] : y

  const unread = { count: 0 }
  const read = (cell: string | undefined) => {
    if (!cell?.trim()) return null
    const value = amount(cell)
    if (value === undefined) unread.count++
    return value ?? null
  }

  if (kind === 'scatter') {
    const points = table.rows.flatMap((row) => {
      const at = read(row[xAt])
      return at === null ? [] : [{ at, values: yAt.map((i) => read(row[i])) }]
    })
    if (!points.length) throw new Error(`${x} holds no numbers, and a scatter chart needs them`)
    const shown = thin(points, MAX_POINTS)
    if (shown.length < points.length) {
      notes.push(
        `${shown.length.toLocaleString('en')} of ${points.length.toLocaleString('en')} points are drawn, spread evenly through the file.`,
      )
    }
    tellUnread(unread.count, notes)
    return {
      kind,
      x,
      y,
      xName: x,
      xKind: 'number',
      labels: shown.map(({ at }) => String(at)),
      positions: shown.map(({ at }) => at),
      series: seriesNames.map((name, s) => ({ name, values: shown.map((p) => p.values[s]) })),
      notes,
    }
  }

  const groups = new Map<string, { sums: Sum[]; counts: number[]; rows: number }>()
  for (const row of table.rows) {
    const key = keyOf((row[xAt] ?? '').trim() || '(empty)')
    let group = groups.get(key)
    if (!group) {
      group = { sums: yAt.map(() => new Sum()), counts: yAt.map(() => 0), rows: 0 }
      groups.set(key, group)
    }
    group.rows++
    yAt.forEach((at, s) => {
      const value = read(row[at])
      if (value === null) return
      group.sums[s].add(value)
      group.counts[s]++
    })
  }
  tellUnread(unread.count, notes)

  let points = [...groups].map(([key, group]) => ({
    label: cellOf(key),
    values: counting
      ? [group.rows as number | null]
      : group.sums.map((sum, s) =>
          group.counts[s]
            ? tidy(combine === 'average' ? sum.total / group.counts[s] : sum.total)
            : null,
        ),
  }))

  // a line runs through time or along a scale; only then does the distance mean something
  const xs = points.map(({ label }) => label)
  const own = columns[xAt].kind
  const xKind = own === 'date' || own === 'number' ? own : 'text'
  let positions: number[] | undefined
  if ((kind === 'line' || kind === 'area') && xKind !== 'text' && !groups.has(keyOf('(empty)'))) {
    const at = xKind === 'date' ? moment : amount
    const placed = points.map((point, i) => ({ point, at: at(xs[i])! })).sort((a, b) => a.at - b.at)
    const shown = thin(placed, MAX_POINTS)
    if (shown.length < placed.length) {
      notes.push(
        `${shown.length.toLocaleString('en')} of ${placed.length.toLocaleString('en')} points are drawn, spread evenly.`,
      )
    }
    points = shown.map(({ point }) => point)
    positions = shown.map((each) => each.at)
  } else if (kind === 'pie') {
    if (points.some(({ values }) => (values[0] ?? 0) < 0)) {
      throw new Error('A pie cannot show amounts below zero. Try bars')
    }
    points = points.filter(({ values }) => values[0])
    if (!points.length) throw new Error('There is nothing above zero to draw')
    points.sort((a, b) => b.values[0]! - a.values[0]!)
    points = foldRest(points, MAX_SLICES, combine, notes)
  } else if (kind === 'bar' && xKind === 'date' && !groups.has(keyOf('(empty)'))) {
    points.sort((a, b) => moment(a.label)! - moment(b.label)!)
    if (points.length > MAX_BARS) {
      notes.push(
        `Only the latest ${MAX_BARS} of ${points.length.toLocaleString('en')} dates fit as bars. A line shows them all.`,
      )
      points = points.slice(-MAX_BARS)
    }
  } else if (kind === 'bar' && points.length > MAX_BARS) {
    points.sort((a, b) => (b.values[0] ?? -Infinity) - (a.values[0] ?? -Infinity))
    points = foldRest(points, MAX_BARS, combine, notes)
  } else if (points.length > MAX_POINTS) {
    notes.push(
      `${MAX_POINTS.toLocaleString('en')} of ${points.length.toLocaleString('en')} points are drawn, spread evenly.`,
    )
    points = thin(points, MAX_POINTS)
  }

  return {
    kind,
    x,
    y,
    xName: x,
    xKind: positions ? xKind : 'text',
    labels: points.map(({ label }) => label),
    positions,
    series: seriesNames.map((name, s) => ({ name, values: points.map((p) => p.values[s]) })),
    notes,
  }
}

function tellUnread(count: number, notes: string[]) {
  if (!count) return
  notes.push(
    `${count.toLocaleString('en')} ${count === 1 ? 'cell is' : 'cells are'} not a number and ${count === 1 ? 'was' : 'were'} left out.`,
  )
}

/** Every nth item, the first and last among them. */
function thin<T>(items: T[], most: number): T[] {
  if (items.length <= most) return items
  const step = (items.length - 1) / (most - 1)
  return Array.from({ length: most }, (_, i) => items[Math.round(i * step)])
}

type Point = { label: string; values: (number | null)[] }

/** Keeps the largest and puts the others together, where adding them up makes sense. */
function foldRest(points: Point[], most: number, combine: string, notes: string[]): Point[] {
  if (points.length <= most) return points
  const left = points.slice(0, most - 1)
  const rest = points.slice(most - 1)
  const count = rest.length.toLocaleString('en')
  if (combine === 'average') {
    notes.push(`Only the ${left.length} largest are drawn; ${count} more are not.`)
    return left
  }
  // the data may well have an "Other" of its own
  let label = 'Other'
  while (left.some((point) => point.label === label)) label = `All ${label.toLowerCase()}`
  notes.push(
    `The ${left.length} largest are drawn, and the other ${count} are together as "${label}".`,
  )
  const values = points[0].values.map((_, s) =>
    tidy(rest.reduce((sum, point) => sum + (point.values[s] ?? 0), 0)),
  )
  return [...left, { label, values }]
}
