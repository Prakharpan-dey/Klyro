import type { Json } from './parse'
import { printJson } from './print'

/**
 * Looking around in a JSON value a piece at a time, so that a page can show a
 * file of any size. Places are lists of positions rather than keys: a key can
 * be repeated, a position cannot.
 */

export type Kind = 'object' | 'list' | 'text' | 'number' | 'true/false' | 'null'

export interface Branch {
  /** position of each step from the outermost value */
  at: number[]
  /** the key, or the place in a list */
  label: string
  kind: Kind
  /** how many values are inside; 0 for anything that is not an object or list */
  size: number
  /** the value itself, cut short; empty for objects and lists */
  text: string
}

const SHOWN = 300

export function kindOfJson(value: Json): Kind {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'list'
  if (typeof value === 'object') return value.kind
  return typeof value === 'string' ? 'text' : 'true/false'
}

export function sizeOf(value: Json): number {
  if (Array.isArray(value)) return value.length
  return value !== null && typeof value === 'object' && value.kind === 'object'
    ? value.entries.length
    : 0
}

/** The child at a position, with its key or index. */
function childAt(value: Json, i: number): [string | number, Json] | undefined {
  if (Array.isArray(value)) return i in value ? [i, value[i]] : undefined
  if (value !== null && typeof value === 'object' && value.kind === 'object')
    return value.entries[i]
  return undefined
}

function describe(value: Json, label: string | number, at: number[]): Branch {
  const size = sizeOf(value)
  const kind = kindOfJson(value)
  let text = ''
  if (kind === 'text') {
    const whole = value as string
    text = JSON.stringify(whole.length > SHOWN ? `${whole.slice(0, SHOWN)}…` : whole)
  } else if (kind !== 'object' && kind !== 'list') text = printJson(value, { indent: 0 })
  return { at, label: String(label), kind, size, text }
}

export function valueAt(root: Json, at: number[]): Json {
  let value = root
  for (const i of at) {
    const child = childAt(value, i)
    if (!child) throw new Error('There is nothing at that place')
    value = child[1]
  }
  return value
}

/** The place as code would write it, less the variable in front: items[0]["full name"]. */
export function pathOf(root: Json, at: number[]): string {
  let value = root
  let path = ''
  for (const i of at) {
    const child = childAt(value, i)
    if (!child) break
    const [key, inner] = child
    if (typeof key === 'number') path += `[${key}]`
    else if (/^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(key)) path += path ? `.${key}` : key
    else path += `[${JSON.stringify(key)}]`
    value = inner
  }
  return path
}

export function branches(root: Json, at: number[], from: number, count: number): Branch[] {
  const parent = valueAt(root, at)
  const end = Math.min(sizeOf(parent), from + count)
  const out: Branch[] = []
  for (let i = from; i < end; i++) {
    const [label, value] = childAt(parent, i)!
    out.push(describe(value, label, [...at, i]))
  }
  return out
}

export interface Found {
  hits: (Branch & { path: string })[]
  /** how many there are in all */
  total: number
}

/** Keys and plain values that hold the text, whatever the capitals. */
export function searchJson(root: Json, text: string, most: number): Found {
  const wanted = text.toLowerCase()
  const hits: Found['hits'] = []
  let total = 0

  const visit = (value: Json, at: number[]) => {
    const size = sizeOf(value)
    for (let i = 0; i < size; i++) {
      const [label, inner] = childAt(value, i)!
      const plain =
        typeof inner === 'string'
          ? inner
          : sizeOf(inner) === 0 && !Array.isArray(inner)
            ? printJson(inner, { indent: 0 })
            : ''
      const matches =
        (typeof label === 'string' && label.toLowerCase().includes(wanted)) ||
        plain.toLowerCase().includes(wanted)
      at.push(i)
      if (matches && ++total <= most) {
        const place = [...at]
        hits.push({ ...describe(inner, label, place), path: pathOf(root, place) })
      }
      if (sizeOf(inner)) visit(inner, at)
      at.pop()
    }
  }
  visit(root, [])
  return { hits, total }
}
