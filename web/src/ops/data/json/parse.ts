/**
 * Reads JSON without losing any of it.
 *
 * JSON.parse turns 12345678901234567890 into 12345678901234567000 and 1.50
 * into 1.5, keeps only the last of two equal keys, moves keys that look like
 * numbers to the front, and describes a mistake differently in every browser.
 * Here numbers stay as they were written, keys stay in order, repeats are
 * kept and reported, and a mistake comes with its line and column.
 */

export interface JsonNumber {
  kind: 'number'
  /** as written, e.g. "1.50" */
  text: string
}

export interface JsonObject {
  kind: 'object'
  /** in the order written, repeated keys included */
  entries: [string, Json][]
}

export type Json = null | boolean | string | JsonNumber | JsonObject | Json[]

export interface Place {
  /** both counted from 1 */
  line: number
  column: number
}

export class JsonError extends Error implements Place {
  /** what is wrong, without the place */
  readonly problem: string
  readonly line: number
  readonly column: number

  constructor(problem: string, { line, column }: Place) {
    super(`${problem} (line ${line}, column ${column})`)
    this.problem = problem
    this.line = line
    this.column = column
  }
}

export interface JsonText {
  value: Json
  /** keys that appear more than once in one object, with where the repeat is */
  repeats: (Place & { key: string })[]
}

/** Deeper than any real file, and well short of what overflows the stack. */
const MAX_DEPTH = 1000

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const WORD = /[\p{L}_$][\p{L}\p{N}_$]*/uy
const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
}

/** Line and column of a position in some text. */
export function placeOf(text: string, at: number): Place {
  let line = 1
  let start = 0
  for (const found of text.slice(0, at).matchAll(/\r\n|\n|\r/g)) {
    line++
    start = found.index + found[0].length
  }
  return { line, column: at - start + 1 }
}

export function parseJson(text: string): JsonText {
  let at = 0
  const repeated: { key: string; at: number }[] = []

  const fail = (problem: string, where = at): never => {
    throw new JsonError(problem, placeOf(text, where))
  }

  const skipSpace = () => {
    for (;;) {
      const code = text.charCodeAt(at)
      if (code !== 32 && code !== 10 && code !== 13 && code !== 9) break
      at++
    }
    if (text[at] === '/' && (text[at + 1] === '/' || text[at + 1] === '*')) {
      fail('JSON cannot hold comments')
    }
  }

  const readString = (): string => {
    const opened = at
    at++
    let value = ''
    let from = at
    for (;;) {
      const code = text.charCodeAt(at)
      if (code === 34) {
        value += text.slice(from, at)
        at++
        return value
      }
      if (Number.isNaN(code)) fail('This text is never closed with a "', opened)
      if (code < 32) {
        if (code === 10 || code === 13) fail('This text is not closed before the line ends', opened)
        fail('A tab or control character inside text has to be written as an escape, like \\t')
      }
      if (code !== 92) {
        at++
        continue
      }
      value += text.slice(from, at)
      const escape = text[at + 1]
      if (escape === 'u') {
        const digits = text.slice(at + 2, at + 6)
        if (!/^[\da-fA-F]{4}$/.test(digits)) fail('\\u must be followed by four hex digits')
        value += String.fromCharCode(parseInt(digits, 16))
        at += 6
      } else {
        const plain = ESCAPES[escape]
        if (plain === undefined) fail(`\\${escape ?? ''} is not an escape JSON knows`)
        value += plain
        at += 2
      }
      from = at
    }
  }

  const readValue = (depth: number): Json => {
    if (depth > MAX_DEPTH) fail(`This is nested more than ${MAX_DEPTH} levels deep`)
    const char = text[at]
    if (char === '{') return readObject(depth)
    if (char === '[') return readArray(depth)
    if (char === '"') return readString()
    if (char === undefined) return fail('The text ends where a value should be')
    if (char === "'") return fail('Text needs double quotes, not single ones')

    NUMBER.lastIndex = at
    const number = NUMBER.exec(text)?.[0]
    if (number) {
      const start = at
      at += number.length
      if (/[\d.eE+-]/.test(text[at] ?? '')) {
        fail(
          /^-?0$/.test(number) && /\d/.test(text[at])
            ? 'A number cannot start with 0'
            : 'This is not a number JSON can hold',
          start,
        )
      }
      return { kind: 'number', text: number }
    }

    WORD.lastIndex = at
    const word = WORD.exec(text)?.[0]
    if (word) {
      const known = word === 'null' ? null : word === 'true' ? true : word === 'false' ? false : 0
      if (known === 0) return fail(`${word.slice(0, 40)} is not a value; text needs double quotes`)
      at += word.length
      return known
    }
    if (char === ',' || char === ']' || char === '}') return fail('A value is missing here')
    return fail(`${String.fromCodePoint(text.codePointAt(at)!)} cannot start a value`)
  }

  const readArray = (depth: number): Json[] => {
    const items: Json[] = []
    const opened = at
    at++
    skipSpace()
    if (text[at] === ']') {
      at++
      return items
    }
    for (;;) {
      items.push(readValue(depth + 1))
      if (listGoesOn(']', 'list', opened)) continue
      return items
    }
  }

  const readObject = (depth: number): JsonObject => {
    const entries: [string, Json][] = []
    const seen = new Set<string>()
    const opened = at
    at++
    skipSpace()
    if (text[at] === '}') {
      at++
      return { kind: 'object', entries }
    }
    for (;;) {
      if (text[at] !== '"') {
        fail(
          text[at] === undefined
            ? 'This object is never closed with a }'
            : 'A key in double quotes should be here',
          text[at] === undefined ? opened : at,
        )
      }
      const keyAt = at
      const key = readString()
      if (seen.has(key)) repeated.push({ key, at: keyAt })
      seen.add(key)
      skipSpace()
      if (text[at] !== ':') fail('A : is missing after this key')
      at++
      skipSpace()
      entries.push([key, readValue(depth + 1)])
      if (listGoesOn('}', 'object', opened)) continue
      return { kind: 'object', entries }
    }
  }

  /** After an item: true with the next one ahead, false once `close` is passed. */
  const listGoesOn = (close: ']' | '}', what: string, opened: number): boolean => {
    skipSpace()
    if (text[at] === close) {
      at++
      return false
    }
    if (text[at] === undefined) fail(`This ${what} is never closed with a ${close}`, opened)
    if (text[at] !== ',') fail(`A , or ${close} is missing here`)
    const comma = at
    at++
    skipSpace()
    if (text[at] === close) fail(`Remove this comma: nothing follows it in the ${what}`, comma)
    return true
  }

  skipSpace()
  if (at >= text.length) fail('There is no JSON here')
  const value = readValue(0)
  skipSpace()
  if (at < text.length) fail('The JSON ends before this; only one value is allowed')

  return { value, repeats: repeated.map((r) => ({ key: r.key, ...placeOf(text, r.at) })) }
}

/** The ordinary JavaScript value, for code that can live with its rounding. */
export function toPlain(value: Json): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(toPlain)
  if (value.kind === 'number') return Number(value.text)
  // fromEntries defines a "__proto__" key like any other instead of obeying it
  return Object.fromEntries(value.entries.map(([key, inner]) => [key, toPlain(inner)]))
}
