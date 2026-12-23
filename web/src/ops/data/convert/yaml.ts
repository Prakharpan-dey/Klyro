import {
  Scalar,
  type Alias,
  Document,
  isAlias,
  isMap,
  isPair,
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

/** Any way YAML can spell a whole number, in plain digits, however long. */
function wholeNumber(source: string): string | undefined {
  const [, sign, digits] = /^([+-]?)(0x[\da-f]+|0o[0-7]+|\d+)$/i.exec(source) ?? []
  if (!digits) return undefined
  return (sign === '-' ? '-' : '') + BigInt(digits)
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
  /** numbers that lost a zero in front, and keys that became the same */
  const zeros: string[] = []
  const twice: string[] = []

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

    /** Keys are always text in JSON, so 200 becomes "200". */
    const nameOf = (key: ParsedNode): string => {
      const name = read(key)
      return typeof name === 'string' ? name : printJson(name, { indent: 0 })
    }

    const readOwn = (node: Exclude<ParsedNode, Alias.Parsed>): Json => {
      if (isSeq(node)) {
        // !!omap and !!pairs are lists of single keys
        const pairs = node.items.filter((item) => isPair(item)) as Pair<
          ParsedNode,
          ParsedNode | null
        >[]
        if (!pairs.length) return node.items.map((item) => read(item as ParsedNode))
        const each = pairs.map(({ key, value }): [string, Json] => [nameOf(key), read(value)])
        return String(node.tag).endsWith('omap')
          ? { kind: 'object', entries: each }
          : each.map((entry) => ({ kind: 'object', entries: [entry] }))
      }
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
          const name = nameOf(key)
          if (own.has(name)) twice.push(name)
          own.set(name, read(value))
        }
        for (const [k, v] of merged) if (!own.has(k)) own.set(k, v)
        return { kind: 'object', entries: [...own] }
      }
      return scalar(node.value, isScalar(node) ? node.source : undefined)
    }

    const scalar = (value: unknown, source: string | undefined): Json => {
      if (typeof value === 'number') {
        if (source && JSON_NUMBER.test(source)) return { kind: 'number', text: source }
        const whole = source && wholeNumber(source)
        // YAML 1.1 reads 012 as eight and two, so the value decides
        if (whole && Number(whole) === value) {
          if (/^[+-]?0\d/.test(source)) zeros.push(source)
          return { kind: 'number', text: whole }
        }
        const [, minus, zero, decimal] = /^([+-]?)(0*)(\d+\.\d+)$/.exec(source ?? '') ?? []
        if (decimal) {
          if (zero) zeros.push(source!)
          return { kind: 'number', text: (minus === '-' ? '-' : '') + decimal }
        }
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
  if (zeros.length) {
    notes.push(
      `${zeros[0]} is a number in YAML and lost its zero in front${zeros.length > 1 ? `, and so did ${zeros.length - 1} more` : ''}. Put quotes around codes to keep them.`,
    )
  }
  if (twice.length) {
    notes.push(
      `"${twice[0]}" is there twice once keys are text, as JSON has them; the last was kept.`,
    )
  }
  const tags = documents.flatMap(({ warnings }) =>
    warnings.filter(({ code }) => code === 'TAG_RESOLVE_FAILED'),
  )
  if (tags.length) {
    const [tag] = /![^\s]+/.exec(tags[0].message) ?? ['A tag']
    notes.push(
      `JSON has no place for tags such as ${tag}, so ${tags.length === 1 ? 'one was' : `${tags.length} were`} left out and only the values kept.`,
    )
  }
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
