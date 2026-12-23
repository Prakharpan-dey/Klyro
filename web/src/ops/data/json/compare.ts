import { diffLines } from '@/lib/diff'
import { keyOf } from '../table/key'
import type { Json, JsonObject } from './parse'
import { printJson } from './print'

export interface JsonChange {
  kind: 'added' | 'removed' | 'changed'
  /** where, as code would write it */
  path: string
  before?: Json
  after?: Json
}

export interface JsonCompareOptions {
  /**
   * 'order': a list is a sequence, so a moved item is a difference.
   * 'match': items are paired by their id, or by being equal, wherever they are.
   */
  lists: 'order' | 'match'
}

const isObject = (value: Json): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'

/** 1.50, 1.5 and 15e-1 as one text, without a rounding that could join different numbers. */
export function plainNumber(text: string): string {
  const [, sign, whole, fraction = '', power = '0'] =
    /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text)!
  const digits = (whole + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  const kept = digits.replace(/0+$/, '')
  return `${sign}${kept}e${Number(power) - fraction.length + digits.length - kept.length}`
}

/** The same text for values that mean the same, whatever the order of their keys. */
function fingerprint(value: Json): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(fingerprint).join()}]`
  if (value.kind === 'number') return plainNumber(value.text)
  const own = [...new Map(value.entries)].map(
    ([key, inner]) => `${JSON.stringify(key)}:${fingerprint(inner)}`,
  )
  return `{${own.sort().join()}}`
}

const NAMES = ['id', '_id', 'uuid', 'key', 'code', 'name']

/** The key that tells the items of both lists apart, when there is one. */
function idKey(a: Json[], b: Json[]): string | undefined {
  const items = [...a, ...b]
  if (!items.length || !items.every(isObject)) return undefined
  return NAMES.find((name) =>
    [a, b].every((list) => {
      const ids = (list as JsonObject[]).map((item) => {
        const value = new Map(item.entries).get(name)
        return value === undefined || value === null || Array.isArray(value) || isObject(value)
          ? undefined
          : fingerprint(value)
      })
      return !ids.includes(undefined) && new Set(ids).size === ids.length
    }),
  )
}

export function compareJson(
  before: Json,
  after: Json,
  { lists }: JsonCompareOptions,
): JsonChange[] {
  const changes: JsonChange[] = []

  const key = (path: string, name: string) =>
    /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(name)
      ? path
        ? `${path}.${name}`
        : name
      : `${path}[${JSON.stringify(name)}]`

  const compare = (a: Json, b: Json, path: string) => {
    if (isObject(a) && isObject(b)) {
      const old = new Map(a.entries)
      const now = new Map(b.entries)
      for (const [name, value] of old) {
        if (now.has(name)) compare(value, now.get(name)!, key(path, name))
        else changes.push({ kind: 'removed', path: key(path, name), before: value })
      }
      for (const [name, value] of now) {
        if (!old.has(name)) changes.push({ kind: 'added', path: key(path, name), after: value })
      }
    } else if (Array.isArray(a) && Array.isArray(b)) {
      if (lists === 'match') compareMatched(a, b, path)
      else compareInOrder(a, b, path)
    } else if (fingerprint(a) !== fingerprint(b)) {
      changes.push({ kind: 'changed', path: path || '(everything)', before: a, after: b })
    }
  }

  const compareMatched = (a: Json[], b: Json[], path: string) => {
    const id = idKey(a, b)
    const idValue = (item: Json) => new Map((item as JsonObject).entries).get(id!)!
    const idOf = (item: Json) => fingerprint(id === undefined ? item : idValue(item))
    const place = (item: Json, i: number) => {
      if (id === undefined) return `${path}[${i}]`
      const own = idValue(item)
      return `${path}[${id}=${typeof own === 'string' ? own : printJson(own, { indent: 0 })}]`
    }

    // equal items wait in line, so repeated ones pair off one by one
    const waiting = new Map<string, number[]>()
    a.forEach((item, i) => {
      const own = keyOf(idOf(item))
      const line = waiting.get(own)
      if (line) line.push(i)
      else waiting.set(own, [i])
    })
    const paired = new Map<number, number>()
    const fresh: number[] = []
    b.forEach((item, i) => {
      const at = waiting.get(keyOf(idOf(item)))?.shift()
      if (at === undefined) fresh.push(i)
      else paired.set(at, i)
    })
    a.forEach((item, i) => {
      const at = paired.get(i)
      if (at === undefined) changes.push({ kind: 'removed', path: place(item, i), before: item })
      else if (id !== undefined) compare(item, b[at], place(item, i))
    })
    for (const i of fresh) changes.push({ kind: 'added', path: place(b[i], i), after: b[i] })
  }

  /** Finds what stayed, then pairs what is left between, so one insert is one difference. */
  const compareInOrder = (a: Json[], b: Json[], path: string) => {
    let i = 0
    let j = 0
    let gone: number[] = []
    let come: number[] = []
    const settle = () => {
      const both = Math.min(gone.length, come.length)
      for (let n = 0; n < both; n++) compare(a[gone[n]], b[come[n]], `${path}[${come[n]}]`)
      for (const at of gone.slice(both)) {
        changes.push({ kind: 'removed', path: `${path}[${at}]`, before: a[at] })
      }
      for (const at of come.slice(both)) {
        changes.push({ kind: 'added', path: `${path}[${at}]`, after: b[at] })
      }
      gone = []
      come = []
    }
    for (const { kind } of diffLines(a.map(fingerprint), b.map(fingerprint))) {
      if (kind === 'remove') gone.push(i++)
      else if (kind === 'add') come.push(j++)
      else {
        settle()
        i++
        j++
      }
    }
    settle()
  }

  compare(before, after, '')
  return changes
}

/** One row for each change, for a table or a file. */
export function changeRows(changes: JsonChange[]): string[][] {
  const text = (value: Json | undefined) =>
    value === undefined ? '' : printJson(value, { indent: 0 })
  return changes.map(({ kind, path, before, after }) => [kind, path, text(before), text(after)])
}

export const CHANGE_NAMES = ['change', 'where', 'before', 'after']
