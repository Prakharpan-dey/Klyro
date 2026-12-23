import type { Json } from '../../data/json/parse'

/**
 * JSONPath as the standard has it (RFC 9535), over the exact JSON reader.
 *
 * The path is turned into a tree and walked. Nothing is ever run as code,
 * which is how many older versions of this handled filters.
 */

type Step = { deep: boolean; selectors: Selector[] }
type Selector =
  | { kind: 'name'; name: string }
  | { kind: 'all' }
  | { kind: 'index'; at: number }
  | { kind: 'slice'; from?: number; to?: number; step: number }
  | { kind: 'filter'; test: Logic }
interface Query {
  from: '$' | '@'
  steps: Step[]
}
type Logic =
  | { kind: 'or'; parts: Logic[] }
  | { kind: 'and'; parts: Logic[] }
  | { kind: 'not'; part: Logic }
  | { kind: 'exists'; query: Query }
  | { kind: 'test'; call: Call }
  | { kind: 'compare'; op: Comparison; left: Value; right: Value }
type Comparison = '==' | '!=' | '<' | '<=' | '>' | '>='
type Value = { kind: 'literal'; value: Json } | { kind: 'query'; query: Query } | Call
interface Call {
  kind: 'call'
  name: keyof typeof FUNCTIONS
  args: (Value | { kind: 'logic'; logic: Logic })[]
}

export interface Found {
  /** where it is, in the one spelling the standard gives each place */
  path: string
  value: Json
}

/** What each function takes and gives: a value, a list of places, or yes and no. */
const FUNCTIONS = {
  length: { takes: ['value'], gives: 'value' },
  count: { takes: ['nodes'], gives: 'value' },
  value: { takes: ['nodes'], gives: 'value' },
  match: { takes: ['value', 'value'], gives: 'logic' },
  search: { takes: ['value', 'value'], gives: 'logic' },
} as const

const SAFE = BigInt(Number.MAX_SAFE_INTEGER)

/** Only names and single places: the kinds of query that find at most one value. */
const isSingular = ({ steps }: Query) =>
  steps.every(
    ({ deep, selectors }) =>
      !deep && selectors.length === 1 && ['name', 'index'].includes(selectors[0].kind),
  )

export function parsePath(text: string): Query {
  let at = 0
  const fail = (problem: string, where = at): never => {
    throw new Error(`${problem} (at character ${Math.min(where, text.length) + 1} of the path)`)
  }
  const space = () => {
    while (/[ \t\n\r]/.test(text[at] ?? '')) at++
  }
  const eat = (word: string) => {
    if (!text.startsWith(word, at)) return false
    at += word.length
    return true
  }
  const need = (word: string, what = `"${word}"`) => {
    if (!eat(word))
      fail(at < text.length ? `${what} is expected here` : `${what} is missing at the end`)
  }
  const take = (pattern: RegExp) => {
    pattern.lastIndex = at
    const found = pattern.exec(text)?.[0]
    if (found !== undefined) at += found.length
    return found
  }

  const readString = (): string => {
    const quote = text[at]
    const start = at++
    let out = ''
    for (;;) {
      const c = text[at]
      if (c === undefined) fail('This text in quotes is never closed', start)
      if (c === quote) break
      if (c < ' ') fail('A line break or tab has to be written as \\n or \\t here')
      if (c !== '\\') {
        const point = String.fromCodePoint(text.codePointAt(at)!)
        out += point
        at += point.length
        continue
      }
      const next = text[at + 1]
      const plain = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', '/': '/', '\\': '\\' }[next]
      if (plain !== undefined || next === quote) {
        out += plain ?? quote
        at += 2
        continue
      }
      const code =
        /\\u(?:([Dd][89ABab][\da-fA-F]{2})\\u([Dd][C-Fc-f][\da-fA-F]{2})|(?![Dd][89A-Fa-f])([\da-fA-F]{4}))/y
      code.lastIndex = at
      const found = code.exec(text)
      if (!found) fail('This \\ code is not one JSON has')
      const [whole, high, low, one] = found!
      out += high
        ? String.fromCharCode(parseInt(high, 16), parseInt(low, 16))
        : String.fromCharCode(parseInt(one, 16))
      at += whole.length
    }
    at++
    return out
  }

  const readInteger = (): number | undefined => {
    const start = at
    const found = take(/-?\d+/y)
    if (found === undefined) return undefined
    if (/^-?0\d|^-0$/.test(found)) fail(`${found} is not how a whole number is written`, start)
    const value = BigInt(found)
    if (value > SAFE || value < -SAFE) fail('This number is too large', start)
    return Number(value)
  }

  const readSelector = (): Selector => {
    const c = text[at]
    if (c === '"' || c === "'") return { kind: 'name', name: readString() }
    if (eat('*')) return { kind: 'all' }
    if (eat('?')) {
      space()
      return { kind: 'filter', test: readLogic() }
    }
    const start = at
    const from = readInteger()
    const back = at
    space()
    if (!eat(':')) {
      at = back
      if (from === undefined) {
        fail(
          /[\p{L}_]/u.test(text[start] ?? '')
            ? 'A name in brackets needs quotes'
            : 'A name in quotes, a number, * or ? is expected here',
          start,
        )
      }
      return { kind: 'index', at: from! }
    }
    space()
    const to = readInteger()
    let end = at
    space()
    let step = 1
    if (eat(':')) {
      space()
      end = at
      const own = readInteger()
      if (own !== undefined) {
        step = own
        end = at
      }
    }
    at = end
    return { kind: 'slice', from, to, step }
  }

  const readSteps = (): Step[] => {
    const steps: Step[] = []
    for (;;) {
      const back = at
      space()
      const deep = eat('..')
      if (text[at] === '[') {
        at++
        const selectors: Selector[] = []
        do {
          space()
          selectors.push(readSelector())
          space()
        } while (eat(','))
        need(']')
        steps.push({ deep, selectors })
        continue
      }
      if (!deep && !eat('.')) {
        // spaces are only part of the path when another step follows
        at = back
        return steps
      }
      if (eat('*')) {
        steps.push({ deep, selectors: [{ kind: 'all' }] })
        continue
      }
      const name = take(/[A-Za-z_\u0080-\u{10FFFF}][\w\u0080-\u{10FFFF}]*/uy)
      if (name === undefined || /\p{Cs}/u.test(name)) {
        fail(
          at < text.length
            ? 'A name is expected here. One with other signs goes in brackets: ["first name"]'
            : 'A name is missing at the end',
        )
      }
      steps.push({ deep, selectors: [{ kind: 'name', name: name! }] })
    }
  }

  const readQuery = (): Query => {
    const from = text[at++] as '$' | '@'
    return { from, steps: readSteps() }
  }

  const readCall = (): Call | undefined => {
    const start = at
    const name = take(/[a-z][a-z\d_]*(?=\()/y)
    if (!name) return undefined
    if (!Object.hasOwn(FUNCTIONS, name)) fail(`${name}() is not a function JSONPath has`, start)
    const known = name as Call['name']
    const takes: readonly string[] = FUNCTIONS[known].takes
    at++
    const args: Call['args'] = []
    space()
    if (text[at] !== ')') {
      do {
        space()
        const where = at
        const wants = takes[args.length]
        if (!wants)
          fail(`${name}() takes ${takes.length === 1 ? 'one value' : 'two values'}`, where)
        const value = readValue()
        if (!value) fail('A value or a path is expected here', where)
        const single =
          value!.kind === 'query'
            ? isSingular(value!.query)
            : value!.kind === 'literal' || FUNCTIONS[value!.name].gives === 'value'
        if (wants === 'nodes' ? value!.kind !== 'query' : !single) {
          fail(
            wants === 'nodes'
              ? `${name}() takes a path`
              : `${name}() takes one value, and this path can find several`,
            where,
          )
        }
        args.push(value!)
        space()
      } while (eat(','))
    }
    need(')')
    if (args.length < takes.length)
      fail(`${name}() needs ${takes.length === 1 ? 'a value' : 'two values'}`, start)
    return { kind: 'call', name: known, args }
  }

  const readValue = (): Value | undefined => {
    const c = text[at]
    if (c === '"' || c === "'") return { kind: 'literal', value: readString() }
    if (c === '$' || c === '@') return { kind: 'query', query: readQuery() }
    const number = take(/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/y)
    if (number !== undefined) return { kind: 'literal', value: { kind: 'number', text: number } }
    const word = take(/(?:true|false|null)(?![\w(])/y)
    if (word) return { kind: 'literal', value: word === 'null' ? null : word === 'true' }
    return readCall()
  }

  const readBasic = (): Logic => {
    if (eat('!')) {
      space()
      const start = at
      const part = eat('(') ? closed() : readTest()
      if (part.kind === 'compare') fail('! goes before brackets here: !(@.a == 1)', start)
      return { kind: 'not', part }
    }
    if (eat('(')) return closed()
    return readTest()
  }
  /** What is in brackets counts as one test, whatever is inside. */
  const closed = (): Logic => {
    space()
    const inner = readLogic()
    space()
    need(')')
    return inner.kind === 'compare' ? { kind: 'and', parts: [inner] } : inner
  }
  const readTest = (): Logic => {
    const start = at
    const left = readValue()
    if (!left) fail('A test is expected here, such as @.price < 10')
    const back = at
    space()
    const op = take(/==|!=|<=|>=|<|>/y) as Comparison | undefined
    if (!op) {
      if (text[at] === '=') fail('Use == to compare')
      at = back
      if (left!.kind === 'query') return { kind: 'exists', query: left!.query }
      if (left!.kind === 'call' && FUNCTIONS[left!.name].gives === 'logic') {
        return { kind: 'test', call: left! }
      }
      fail('This has to be compared with something', start)
    }
    space()
    const where = at
    const right = readValue()
    if (!right) fail('A value is expected after the comparison')
    for (const [side, place] of [
      [left!, start],
      [right!, where],
    ] as const) {
      if (side.kind === 'query' && !isSingular(side.query)) {
        fail('This path can find several values, and only one can be compared', place)
      }
      if (side.kind === 'call' && FUNCTIONS[side.name].gives === 'logic') {
        fail(`${side.name}() already says yes or no, so it is not compared`, place)
      }
    }
    return { kind: 'compare', op: op!, left: left!, right: right! }
  }
  const readAll = (sign: '&&' | '||', next: () => Logic): Logic => {
    const parts = [next()]
    for (;;) {
      const back = at
      space()
      if (!eat(sign)) {
        at = back
        break
      }
      space()
      parts.push(next())
    }
    return parts.length === 1 ? parts[0] : { kind: sign === '&&' ? 'and' : 'or', parts }
  }
  const readLogic = (): Logic => readAll('||', () => readAll('&&', readBasic))

  if (text[0] !== '$') fail('A path starts with $', 0)
  const query = readQuery()
  if (at < text.length) {
    fail(
      /\s/.test(text[at])
        ? 'There is a space at the end of the path'
        : 'This is not part of a path',
    )
  }
  return query
}

const isObject = (value: Json) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && value.kind === 'object'
    ? value
    : undefined

/** A repeated key counts once, with its last value, as nearly every reader has it. */
function entriesOf(value: Json): [string, Json][] {
  const object = isObject(value)
  if (!object) return []
  const last = new Map(object.entries)
  return last.size === object.entries.length ? object.entries : [...last]
}

const quoted = (name: string) =>
  // oxlint-disable-next-line no-control-regex -- these are what has to be spelled out
  `['${name.replace(/[\\'\u0000-\u001f]/g, (c) => {
    const short = { '\b': 'b', '\t': 't', '\n': 'n', '\f': 'f', '\r': 'r', "'": "'", '\\': '\\' }[c]
    return `\\${short ?? `u${c.charCodeAt(0).toString(16).padStart(4, '0')}`}`
  })}']`

/** Two numbers as they are written, without rounding whole ones. */
function compareNumbers(a: string, b: string): number {
  const whole = /^-?\d+$/
  if (whole.test(a) && whole.test(b)) {
    const [x, y] = [BigInt(a), BigInt(b)]
    return x < y ? -1 : x > y ? 1 : 0
  }
  return Number(a) - Number(b)
}

type Maybe = { value: Json } | undefined

function equal(a: Maybe, b: Maybe): boolean {
  if (!a || !b) return !a && !b
  const [x, y] = [a.value, b.value]
  if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') return x === y
  if (Array.isArray(x) || Array.isArray(y)) {
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false
    return x.every((each, i) => equal({ value: each }, { value: y[i] }))
  }
  if (x.kind === 'number' || y.kind === 'number') {
    return x.kind === 'number' && y.kind === 'number' && compareNumbers(x.text, y.text) === 0
  }
  const [left, right] = [entriesOf(x), new Map(entriesOf(y))]
  return (
    left.length === right.size &&
    left.every(([k, v]) => right.has(k) && equal({ value: v }, { value: right.get(k)! }))
  )
}

function less(a: Maybe, b: Maybe): boolean {
  if (!a || !b) return false
  const [x, y] = [a.value, b.value]
  if (typeof x === 'string' && typeof y === 'string') {
    // by code point; JavaScript's own < goes by halves of an emoji
    const [p, q] = [[...x], [...y]]
    const at = p.findIndex((c, i) => c !== q[i])
    if (at < 0) return p.length < q.length
    return at < q.length && p[at].codePointAt(0)! < q[at].codePointAt(0)!
  }
  if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') return false
  if (Array.isArray(x) || Array.isArray(y) || x.kind !== 'number' || y.kind !== 'number') {
    return false
  }
  return compareNumbers(x.text, y.text) < 0
}

/** Patterns here are the plain kind, where . means anything but a line break. */
function pattern(text: string, whole: boolean): RegExp | undefined {
  let inside = false
  const source = text.replace(/\\[\s\S]|[[\].^$]/g, (c) => {
    if (c.length > 1) return c
    if (c === '[') inside = true
    else if (c === ']') inside = false
    else if (!inside && c === '.') return '[^\\n\\r]'
    // the plain kind has no marks for the start and the end, so these are only signs
    else if (!inside) return `\\${c}`
    return c
  })
  try {
    return new RegExp(whole ? `^(?:${source})$` : source, 'u')
  } catch {
    return undefined
  }
}

const MOST = 100_000

export function runPath(root: Json, query: Query): Found[] {
  const patterns = new Map<string, RegExp | undefined>()

  const follow = (start: Found, steps: Step[]): Found[] => {
    let nodes = [start]
    for (const { deep, selectors } of steps) {
      const next: Found[] = []
      const from = (node: Found) => {
        for (const selector of selectors) select(node, selector, next)
        if (next.length > MOST) {
          throw new Error(`This path finds over ${MOST.toLocaleString('en')} values`)
        }
        if (deep) for (const child of children(node)) from(child)
      }
      for (const node of nodes) from(node)
      nodes = next
    }
    return nodes
  }

  const children = ({ path, value }: Found): Found[] =>
    Array.isArray(value)
      ? value.map((each, i) => ({ path: `${path}[${i}]`, value: each }))
      : entriesOf(value).map(([k, v]) => ({ path: path + quoted(k), value: v }))

  const select = (node: Found, selector: Selector, out: Found[]) => {
    const { path, value } = node
    if (selector.kind === 'name') {
      const found = entriesOf(value).findLast(([k]) => k === selector.name)
      if (found) out.push({ path: path + quoted(selector.name), value: found[1] })
    } else if (selector.kind === 'all') {
      for (const child of children(node)) out.push(child)
    } else if (selector.kind === 'filter') {
      for (const child of children(node)) if (holds(selector.test, child)) out.push(child)
    } else if (Array.isArray(value)) {
      const { length } = value
      if (selector.kind === 'index') {
        const i = selector.at < 0 ? length + selector.at : selector.at
        if (i >= 0 && i < length) out.push({ path: `${path}[${i}]`, value: value[i] })
        return
      }
      const { step } = selector
      if (!step) return
      const place = (n: number) => (n < 0 ? length + n : n)
      const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high)
      if (step > 0) {
        const to = clamp(place(selector.to ?? length), 0, length)
        for (let i = clamp(place(selector.from ?? 0), 0, length); i < to; i += step) {
          out.push({ path: `${path}[${i}]`, value: value[i] })
        }
      } else {
        const to = selector.to === undefined ? -1 : clamp(place(selector.to), -1, length - 1)
        const from = clamp(place(selector.from ?? length - 1), -1, length - 1)
        for (let i = from; i > to; i += step) out.push({ path: `${path}[${i}]`, value: value[i] })
      }
    }
  }

  const find = ({ from, steps }: Query, node: Found) =>
    follow(from === '$' ? { path: '$', value: root } : node, steps)

  const valueOf = (value: Value, node: Found): Maybe => {
    if (value.kind === 'literal') return { value: value.value }
    if (value.kind === 'query') return find(value.query, node)[0]
    const [first] = value.args as Value[]
    if (value.name === 'length') {
      const given = valueOf(first, node)?.value
      const size =
        typeof given === 'string'
          ? [...given].length
          : Array.isArray(given)
            ? given.length
            : given !== undefined && isObject(given)
              ? entriesOf(given).length
              : undefined
      return size === undefined ? undefined : { value: { kind: 'number', text: String(size) } }
    }
    const found = first.kind === 'query' ? find(first.query, node) : []
    if (value.name === 'count') return { value: { kind: 'number', text: String(found.length) } }
    return found.length === 1 ? found[0] : undefined
  }

  const holds = (logic: Logic, node: Found): boolean => {
    if (logic.kind === 'or') return logic.parts.some((part) => holds(part, node))
    if (logic.kind === 'and') return logic.parts.every((part) => holds(part, node))
    if (logic.kind === 'not') return !holds(logic.part, node)
    if (logic.kind === 'exists') return find(logic.query, node).length > 0
    if (logic.kind === 'test') {
      const { name, args } = logic.call
      const [text, given] = (args as Value[]).map((arg) => valueOf(arg, node)?.value)
      if (typeof text !== 'string' || typeof given !== 'string') return false
      const key = name + given
      if (!patterns.has(key)) patterns.set(key, pattern(given, name === 'match'))
      return patterns.get(key)?.test(text) ?? false
    }
    const [a, b] = [valueOf(logic.left, node), valueOf(logic.right, node)]
    if (logic.op === '==') return equal(a, b)
    if (logic.op === '!=') return !equal(a, b)
    if (logic.op === '<') return less(a, b)
    if (logic.op === '>') return less(b, a)
    if (logic.op === '<=') return less(a, b) || equal(a, b)
    return less(b, a) || equal(a, b)
  }

  return follow({ path: '$', value: root }, query.steps)
}
