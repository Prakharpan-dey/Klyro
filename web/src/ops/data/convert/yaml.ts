import {
  Scalar,
  type Alias,
  Document,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseAllDocuments,
  type Pair,
  type ParsedNode,
  type ScalarTag,
} from 'yaml'
import type { Json, JsonNumber } from '../json/parse'
import { printJson } from '../json/print'

/**
 * YAML both ways. The library reads and writes the syntax; the values go
 * through the tree in between, because its plain JavaScript output rounds long
 * numbers and turns 1.50 into 1.5.
 */

const JSON_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/

/**
 * A few lines of YAML can stand for billions of values by repeating a block
 * inside a block. No real file comes near this many.
 */
const MAX_VALUES = 5_000_000

export interface Converted<T> {
  value: T
  notes: string[]
}

export function yamlToJson(text: string): Converted<Json> {
  const documents = parseAllDocuments(text, { uniqueKeys: true })
  const notes: string[] = []
  if (!Array.isArray(documents) || !documents.length) throw new Error('There is no YAML here')
  for (const { errors } of documents) {
    if (errors.length) {
      const [{ message, linePos }] = errors
      // the library adds the place and a drawing of the line after the message
      const problem = message.split(/ at line \d+/)[0].replace(/:?\s*$/, '')
      const at = linePos?.[0]
      throw new Error(at ? `${problem} (line ${at.line}, column ${at.col})` : problem)
    }
  }

  let made = 0
  let odd = 0

  const count = (more: number) => {
    made += more
    if (made > MAX_VALUES) throw new Error('This YAML repeats itself into too many values')
  }

  const convert = (document: Document.Parsed) => {
    // each block that has a name, once it is read, and how many values it stands for
    const named = new Map<string, { value: Json; size: number }>()

    const read = (node: ParsedNode | null | undefined): Json => {
      if (!node) return null
      if (isAlias(node)) {
        const target = named.get(node.source)
        if (!target) throw new Error(`*${node.source} is used inside itself, or before it is named`)
        count(target.size)
        return target.value
      }
      const before = made
      count(1)
      const value = readOwn(node)
      if (node.anchor) named.set(node.anchor, { value, size: made - before })
      return value
    }

    const readOwn = (node: Exclude<ParsedNode, Alias.Parsed>): Json => {
      if (isSeq(node)) return node.items.map((item) => read(item as ParsedNode))
      if (isMap(node)) {
        const own = new Map<string, Json>()
        const merged = new Map<string, Json>()
        for (const { key, value } of node.items as Pair<ParsedNode, ParsedNode | null>[]) {
          // "<<: *base" fills in the keys of another block, never replacing own ones
          if (isScalar(key) && key.value === '<<' && key.type === 'PLAIN') {
            const from = read(value)
            for (const each of Array.isArray(from) ? from : [from]) {
              if (each === null || typeof each !== 'object' || Array.isArray(each)) continue
              if (each.kind !== 'object') continue
              for (const [k, v] of each.entries) if (!merged.has(k)) merged.set(k, v)
            }
            continue
          }
          const name = read(key)
          own.set(typeof name === 'string' ? name : printJson(name, { indent: 0 }), read(value))
        }
        for (const [k, v] of merged) if (!own.has(k)) own.set(k, v)
        return { kind: 'object', entries: [...own] }
      }
      return scalar(node.value, isScalar(node) ? node.source : undefined)
    }

    const scalar = (value: unknown, source: string | undefined): Json => {
      if (typeof value === 'number') {
        if (source && JSON_NUMBER.test(source)) return { kind: 'number', text: source }
        // .inf and .nan have no number in JSON; 0x1f and +5 do
        if (!Number.isFinite(value)) {
          odd++
          return source ?? String(value)
        }
        return { kind: 'number', text: String(value) }
      }
      if (value === null || value === undefined) return null
      if (typeof value === 'string' || typeof value === 'boolean') return value
      // a !!binary block, for one
      odd++
      return source ?? String(value)
    }

    return read(document.contents)
  }

  const values = documents.map(convert)
  if (odd) notes.push(`${odd} ${odd === 1 ? 'value' : 'values'} JSON has no kind for became text.`)
  if (values.length === 1) return { value: values[0], notes }
  notes.push(`The ${values.length} documents in the file became one list.`)
  return { value: values, notes }
}

/** Written as it was read; the library would go through a JavaScript number. */
class ExactNumber {
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}

const exactNumbers: ScalarTag = {
  tag: 'tag:yaml.org,2002:float',
  default: true,
  identify: (value) => value instanceof ExactNumber,
  resolve: (text) => text,
  stringify: ({ value }) => (value as ExactNumber).text,
}

/**
 * Text over several lines is written as a block, which is easy to read but
 * loses spaces on otherwise empty lines and at the start. Such
 * text goes in quotes instead, with its line breaks spelled out.
 */
const NEEDS_QUOTES = /\r|^\s|\n[ \t]+(\n|$)|[ \t]\n/

/** Bare, these two are instructions to older readers rather than text. */
const SPECIAL = new Set(['=', '<<'])

function yamlText(text: string, outermost = false): string | Scalar<string> {
  const lines = text.includes('\n')
  // a block needs something to be indented under, and the outermost value has nothing
  if (!SPECIAL.has(text) && !(lines && (outermost || NEEDS_QUOTES.test(text)))) return text
  const scalar = new Scalar(text)
  scalar.type = Scalar.QUOTE_DOUBLE
  return scalar
}

export function jsonToYaml(value: Json, indent: number): Converted<string> {
  let repeated = 0
  const plain = (each: Json): unknown => {
    if (typeof each === 'string') return yamlText(each)
    if (each === null || typeof each !== 'object') return each
    if (Array.isArray(each)) return each.map(plain)
    if (each.kind === 'number') return new ExactNumber((each satisfies JsonNumber).text)
    const last = new Map(each.entries)
    repeated += each.entries.length - last.size
    return new Map([...last].map(([key, inner]) => [yamlText(key), plain(inner)]))
  }

  const contents = typeof value === 'string' ? yamlText(value, true) : plain(value)
  const document = new Document(contents, {
    customTags: (tags) => [exactNumbers, ...tags],
    // quotes yes, no and on, which many programs still read as true and false
    compat: 'yaml-1.1',
    // the same block twice is written twice, not as a reference to the first
    aliasDuplicateObjects: false,
  })
  return {
    value: document.toString({ indent, lineWidth: 0 }),
    notes: repeated
      ? [
          `${repeated} ${repeated === 1 ? 'key was' : 'keys were'} repeated in one object; YAML allows each once, so the last was kept.`,
        ]
      : [],
  }
}
