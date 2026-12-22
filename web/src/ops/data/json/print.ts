import type { Json } from './parse'

export interface JsonStyle {
  /** spaces per level, a tab, or 0 for everything on one line */
  indent?: number | '\t'
  /** order the keys of every object */
  sortKeys?: boolean
}

/** Writes JSON laid out as JSON.stringify would, with numbers as they were read. */
export function printJson(value: Json, { indent = 2, sortKeys = false }: JsonStyle = {}): string {
  const step = typeof indent === 'number' ? ' '.repeat(indent) : indent
  const colon = step ? ': ' : ':'

  const list = (open: string, items: string[], close: string, pad: string) => {
    if (!items.length) return open + close
    if (!step) return open + items.join(',') + close
    const inner = pad + step
    return `${open}\n${inner}${items.join(`,\n${inner}`)}\n${pad}${close}`
  }

  const print = (each: Json, pad: string): string => {
    if (each === null || typeof each !== 'object') return JSON.stringify(each)
    const inner = pad + step
    if (Array.isArray(each)) {
      return list(
        '[',
        each.map((item) => print(item, inner)),
        ']',
        pad,
      )
    }
    if (each.kind === 'number') return each.text
    const entries = sortKeys
      ? each.entries.toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      : each.entries
    return list(
      '{',
      entries.map(([key, item]) => JSON.stringify(key) + colon + print(item, inner)),
      '}',
      pad,
    )
  }

  return print(value, '')
}
