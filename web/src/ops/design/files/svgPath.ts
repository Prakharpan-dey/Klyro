/** Path data, read into numbers and written back as short as it goes. */

type Command = 'M' | 'L' | 'H' | 'V' | 'C' | 'S' | 'Q' | 'T' | 'A' | 'Z'
interface Segment {
  command: Command
  /** absolute */
  values: number[]
}

const COUNT: Record<Command, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
}
const NUMBER = /\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/iy
/** The two switches of an arc may be written without any space: a1 1 0 01.5.5 */
const FLAG = /\s*,?\s*([01])/y

/** Undefined when it is not proper path data; it is then better left alone. */
export function readPath(d: string): Segment[] | undefined {
  const out: Segment[] = []
  let at = 0
  let [x, y, startX, startY] = [0, 0, 0, 0]
  let command = ''
  const take = (pattern: RegExp) => {
    pattern.lastIndex = at
    const found = pattern.exec(d)
    if (!found) return undefined
    at = pattern.lastIndex
    return Number(found[1])
  }
  for (;;) {
    const gap = /\s*/y
    gap.lastIndex = at
    gap.exec(d)
    if (gap.lastIndex >= d.length) break
    const letter = /[mlhvcsqtaz]/iy
    letter.lastIndex = gap.lastIndex
    const found = letter.exec(d)
    if (found) {
      command = found[0]
      at = letter.lastIndex
    } else if (!command || /z/i.test(command)) return undefined
    // after the first pair a move goes on as lines
    else if (command === 'M') command = 'L'
    else if (command === 'm') command = 'l'
    const upper = command.toUpperCase() as Command
    if (!out.length && upper !== 'M') return undefined
    const raw: number[] = []
    // right after its letter a command has numbers and no comma
    if (found && /^\s*,/.test(d.slice(at, at + 50))) return undefined
    for (let i = 0; i < COUNT[upper]; i++) {
      const value = take(upper === 'A' && (i === 3 || i === 4) ? FLAG : NUMBER)
      if (value === undefined || !Number.isFinite(value)) return undefined
      raw.push(value)
    }
    const values = command === upper ? raw : raw.map((v, i) => v + offset(upper, i, x, y))
    if (upper === 'Z') [x, y] = [startX, startY]
    else if (upper === 'H') x = values[0]
    else if (upper === 'V') y = values[0]
    else [x, y] = values.slice(-2)
    if (upper === 'M') [startX, startY] = [x, y]
    out.push({ command: upper, values })
  }
  return out.length ? out : undefined
}

/** What a relative number is counted from. */
function offset(command: Command, i: number, x: number, y: number): number {
  if (command === 'H') return x
  if (command === 'V') return y
  if (command === 'A') return i === 5 ? x : i === 6 ? y : 0
  return i % 2 ? y : x
}

/** ".5" for 0.5: every sign counts here. */
export function shortNumber(value: number, digits: number): string {
  const text = String(Number(value.toFixed(digits)))
  if (text === '-0' || text === '0') return '0'
  return text.replace(/^(-?)0\./, '$1.')
}

/** Numbers one after another, with a space only where they would run together. */
export function joinNumbers(parts: string[], before = ''): string {
  let out = ''
  let last = before
  for (const part of parts) {
    const glued =
      !last ||
      part.startsWith('-') ||
      // after a number that has its point already, the next point starts another
      (part.startsWith('.') && /[.e]/.test(last))
    out += glued ? part : ` ${part}`
    last = part
  }
  return out
}

/** `whole` keeps lines without any length, since each point may carry an arrowhead. */
export function writePath(segments: Segment[], digits: number, whole = false): string {
  let out = ''
  /** where the pen is by the rounded numbers, so that small errors never add up */
  let [x, y, startX, startY] = [0, 0, 0, 0]
  let command = ''
  let last = ''
  const round = (v: number) => Number(v.toFixed(digits))
  segments.forEach(({ command: given, values }, i) => {
    let kind = given
    let now = values
    if (kind === 'Z') {
      if (command.toUpperCase() !== 'Z') out += 'z'
      command = 'z'
      last = ''
      ;[x, y] = [startX, startY]
      return
    }
    const end = kind === 'H' ? [values[0], y] : kind === 'V' ? [x, values[0]] : values.slice(-2)
    const [toX, toY] = end.map(round)
    // a line that goes straight across or down needs one number and not two
    if (kind === 'L' && toY === y) [kind, now] = ['H', [values[0]]]
    else if (kind === 'L' && toX === x) [kind, now] = ['V', [values[1]]]
    // a line to where the pen already is draws nothing, unless its ends are what shows
    const still = (kind === 'H' && toX === x) || (kind === 'V' && toY === y)
    const alone = /^[MZ]$/.test(segments[i - 1]?.command ?? '')
    // the curve after it would take its bend from the one before
    const bends = /^[ST]$/.test(segments[i + 1]?.command ?? '')
    if (still && !alone && !bends && !whole) return

    const write = (relative: boolean) => {
      const letter = relative ? kind.toLowerCase() : kind
      const texts = now.map((v, k) => {
        if (kind === 'A' && (k === 3 || k === 4)) return String(v)
        return shortNumber(relative ? round(v) - offset(kind, k, x, y) : v, digits)
      })
      const goesOn =
        letter === command ||
        (letter === 'l' && command === 'm') ||
        (letter === 'L' && command === 'M')
      // a second move cannot go on, it would be read as a line
      const same = goesOn && kind !== 'M'
      const body = joinNumbers(texts, same ? last : '')
      return { letter, text: (same ? '' : letter) + body, last: texts.at(-1)! }
    }
    const [one, two] = [write(true), write(false)]
    const best = two.text.length < one.text.length ? two : one
    out += best.text
    command = best.letter
    last = best.last
    ;[x, y] = [toX, toY]
    if (kind === 'M') [startX, startY] = [x, y]
  })
  return out
}
