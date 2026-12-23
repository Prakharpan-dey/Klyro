import type { Json, JsonObject } from './parse'
import { printJson } from './print'

export interface FlattenOptions {
  /** what goes between the steps of a path */
  separator: string
  /** give the items of a list a path of their own, or keep the list whole */
  lists: 'spread' | 'keep'
}

export interface Reshaped {
  value: Json
  notes: string[]
}

const isObject = (value: Json): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'

/** A list of records is flattened record by record; its own positions say nothing. */
const isRecords = (value: Json): value is JsonObject[] =>
  Array.isArray(value) && value.length > 0 && value.every(isObject)

export function flattenJson(value: Json, { separator, lists }: FlattenOptions): Reshaped {
  const flat = (root: Json): JsonObject => {
    const entries: [string, Json][] = []
    const visit = (each: Json, path: string | undefined) => {
      const inside: [string, Json][] | undefined = isObject(each)
        ? each.entries
        : Array.isArray(each) && lists === 'spread'
          ? each.map((item, i) => [String(i), item])
          : undefined
      // an empty object or list has nothing to stand for it but itself
      if (!inside?.length) {
        entries.push([path ?? '', each])
        return
      }
      for (const [key, inner] of inside) {
        visit(inner, path === undefined ? key : path + separator + key)
      }
    }
    if (isObject(root) && !root.entries.length) return root
    visit(root, undefined)
    return { kind: 'object', entries }
  }

  const plain =
    !isObject(value) && !(Array.isArray(value) && (isRecords(value) || lists === 'spread'))
  if (plain) throw new Error('There is nothing nested here to flatten')
  const made = isRecords(value) ? value.map(flat) : flat(value)
  return {
    value: made,
    notes: comesBack(made, value, separator)
      ? []
      : [
          `This cannot be turned back exactly: a key has "${separator}" in it or at its edge, is there twice, or counts 0, 1, 2 like a list. Another separator may avoid that.`,
        ],
  }
}

/** The surest way to know is to try it. */
function comesBack(flat: Json, original: Json, separator: string): boolean {
  try {
    const { value } = unflattenJson(flat, separator)
    return printJson(value, { indent: 0 }) === printJson(original, { indent: 0 })
  } catch {
    return false
  }
}

/** A step of the way back: either a value, or more steps. */
type Branch = Map<string, Branch | { leaf: Json }>

export function unflattenJson(value: Json, separator: string): Reshaped {
  const build = (root: JsonObject): Json => {
    const tree: Branch = new Map()
    for (const [path, leaf] of root.entries) {
      const steps = path.split(separator)
      let at = tree
      for (const [i, step] of steps.entries()) {
        const found = at.get(step)
        if (i === steps.length - 1) {
          if (found) throw new Error(`"${path}" is there twice, or holds other keys as well`)
          at.set(step, { leaf })
        } else if (found instanceof Map) at = found
        else {
          if (found) {
            throw new Error(
              `"${steps.slice(0, i + 1).join(separator)}" is both a value and the start of "${path}"`,
            )
          }
          const next: Branch = new Map()
          at.set(step, next)
          at = next
        }
      }
    }
    return grow(tree)
  }

  const grow = (branch: Branch): Json => {
    const entries = [...branch].map(([key, inner]): [string, Json] => [
      key,
      inner instanceof Map ? grow(inner) : inner.leaf,
    ])
    // 0, 1, 2 … without a gap is what a list looks like from here
    const places = new Map(entries)
    const isList = entries.length > 0 && entries.every((_, i) => places.has(String(i)))
    return isList ? entries.map((_, i) => places.get(String(i))!) : { kind: 'object', entries }
  }

  if (isObject(value)) return { value: build(value), notes: [] }
  if (isRecords(value)) return { value: value.map(build), notes: [] }
  throw new Error('This needs an object of paths and values, or a list of them')
}
