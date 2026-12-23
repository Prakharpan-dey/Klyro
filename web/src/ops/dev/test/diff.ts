import { diffLines } from '@/lib/diff'

/** Compares two texts line by line, and changed lines word by word. */

export interface DiffOptions {
  ignoreSpaces: boolean
  ignoreCase: boolean
}

export interface DiffPart {
  text: string
  changed: boolean
}

export interface DiffRow {
  kind: 'same' | 'change' | 'add' | 'remove'
  left?: { line: number; parts: DiffPart[] }
  right?: { line: number; parts: DiffPart[] }
}

export interface TextDiff {
  rows: DiffRow[]
  added: number
  removed: number
  changed: number
  /** the standard form that git and patch read */
  patch: string
  /** only the line breaks at the very end, or Windows line endings, differ */
  note?: string
}

type Op = { kind: 'same' | 'add' | 'remove'; left: number; right: number }

/** The longest run of rising numbers, as positions in the list. */
function rising(values: number[]): number[] {
  const ends: number[] = []
  const previous: number[] = []
  values.forEach((value, i) => {
    let low = 0
    let high = ends.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (values[ends[middle]] < value) low = middle + 1
      else high = middle
    }
    previous[i] = low ? ends[low - 1] : -1
    ends[low] = i
  })
  const out: number[] = []
  for (let i = ends.at(-1) ?? -1; i >= 0; i = previous[i]) out.push(i)
  return out.reverse()
}

/** Cells of the exact method's table; past this it would take too much memory. */
const LIMIT = 4_000_000
/** Changes looked for by the method below before giving up. */
const MOST_CHANGES = 3000

/**
 * The fewest changes between two long lists that are mostly the same (Myers,
 * 1986). Its cost follows the number of changes and not the length.
 */
function shortest(a: string[], b: string[]): { kind: Op['kind'] }[] | undefined {
  const [n, m] = [a.length, b.length]
  const most = Math.min(n + m, MOST_CHANGES)
  const far = new Int32Array(2 * most + 3)
  const mid = most + 1
  const steps: Int32Array[] = []
  for (let d = 0; d <= most; d++) {
    steps.push(far.slice(mid - d - 1, mid + d + 2))
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && far[mid + k - 1] < far[mid + k + 1])
      let x = down ? far[mid + k + 1] : far[mid + k - 1] + 1
      while (x < n && x - k < m && a[x] === b[x - k]) x++
      far[mid + k] = x
      if (x >= n && x - k >= m) return trace(steps, n, m)
    }
  }
  return undefined
}

function trace(steps: Int32Array[], n: number, m: number): { kind: Op['kind'] }[] {
  const out: { kind: Op['kind'] }[] = []
  let [x, y] = [n, m]
  for (let d = steps.length - 1; d >= 0; d--) {
    const at = (k: number) => steps[d][k + d + 1]
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const before = down ? k + 1 : k - 1
    const fromX = d ? at(before) : 0
    const fromY = d ? fromX - before : 0
    while (x > fromX && y > fromY) {
      out.push({ kind: 'same' })
      x--
      y--
    }
    if (!d) break
    out.push({ kind: down ? 'add' : 'remove' })
    ;[x, y] = [fromX, fromY]
  }
  return out.reverse()
}

/**
 * Lines that appear once on each side are certain to belong together, so the
 * texts are cut at those first. What is left between them is small enough for
 * the exact method, even in files of many thousands of lines.
 */
function compare(a: string[], b: string[]): Op[] {
  const once = (lines: string[]) => {
    const at = new Map<string, number>()
    lines.forEach((line, i) => at.set(line, at.has(line) ? -1 : i))
    return at
  }
  const ops: Op[] = []
  const exact = (a0: number, a1: number, b0: number, b1: number) => {
    let i = a0
    let j = b0
    const [left, right] = [a.slice(a0, a1), b.slice(b0, b1)]
    const small = left.length * right.length <= LIMIT
    const kinds = (small ? undefined : shortest(left, right)) ?? diffLines(left, right)
    for (const { kind } of kinds) {
      ops.push({ kind, left: i, right: j })
      if (kind !== 'add') i++
      if (kind !== 'remove') j++
    }
  }
  if (a.length * b.length <= LIMIT) {
    exact(0, a.length, 0, b.length)
    return ops
  }
  const right = once(b)
  const pairs = [...once(a)]
    .filter(([line, i]) => i >= 0 && (right.get(line) ?? -1) >= 0)
    .map(([line, i]) => [i, right.get(line)!])
  let i = 0
  let j = 0
  for (const at of rising(pairs.map(([, there]) => there))) {
    const [here, there] = pairs[at]
    exact(i, here, j, there)
    ops.push({ kind: 'same', left: here, right: there })
    i = here + 1
    j = there + 1
  }
  exact(i, a.length, j, b.length)
  return ops
}

const words = (line: string) => line.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) ?? []

/** Two versions of one line, with the words that differ marked. */
function compareWords(before: string, after: string, key: (text: string) => string) {
  const [a, b] = [words(before), words(after)]
  const left: DiffPart[] = []
  const right: DiffPart[] = []
  const push = (to: DiffPart[], text: string, changed: boolean) => {
    const last = to.at(-1)
    if (last && last.changed === changed) last.text += text
    else to.push({ text, changed })
  }
  let i = 0
  let j = 0
  for (const { kind } of diffLines(a.map(key), b.map(key))) {
    if (kind !== 'add') push(left, a[i++], kind === 'remove')
    if (kind !== 'remove') push(right, b[j++], kind === 'add')
  }
  return { left, right }
}

const CONTEXT = 3

function unified(ops: Op[], a: Lines, b: Lines, names: [string, string]): string {
  const hunks: Op[][] = []
  let current: Op[] | undefined
  let quiet = 0
  ops.forEach((op, at) => {
    if (op.kind !== 'same') {
      if (!current) {
        current = ops.slice(Math.max(0, at - CONTEXT), at)
        hunks.push(current)
      }
      current.push(op)
      quiet = 0
    } else if (current) {
      current.push(op)
      quiet++
      // two changes close together share one block
      const next = ops.slice(at + 1, at + 1 + CONTEXT * 2 + 1 - quiet)
      if (quiet >= CONTEXT && next.every(({ kind }) => kind === 'same')) current = undefined
    }
  })
  if (!hunks.length) return ''
  const line = (mark: string, from: Lines, i: number) =>
    `${mark}${from.lines[i]}\n${!from.ended && i === from.lines.length - 1 ? '\\ No newline at end of file\n' : ''}`
  const range = (start: number, size: number) =>
    size === 1 ? `${start + 1}` : `${size ? start + 1 : start},${size}`
  const body = hunks.map((hunk) => {
    const sizes = [
      hunk.filter(({ kind }) => kind !== 'add').length,
      hunk.filter(({ kind }) => kind !== 'remove').length,
    ]
    const head = `@@ -${range(hunk[0].left, sizes[0])} +${range(hunk[0].right, sizes[1])} @@\n`
    // within one change the old lines come first
    const text: string[] = []
    let added: string[] = []
    for (const { kind, left, right } of hunk) {
      if (kind === 'add') added.push(line('+', b, right))
      else {
        if (kind === 'same') {
          text.push(...added)
          added = []
        }
        text.push(line(kind === 'same' ? ' ' : '-', a, left))
      }
    }
    return head + [...text, ...added].join('')
  })
  return `--- ${names[0]}\n+++ ${names[1]}\n${body.join('')}`
}

interface Lines {
  lines: string[]
  /** the last line has a line break after it */
  ended: boolean
}

/** For a patch only \n ends a line; a \r before it is part of what the file holds. */
function rawLines(text: string): Lines {
  const lines = text.split('\n')
  const ended = lines.at(-1) === ''
  if (ended) lines.pop()
  return { lines, ended }
}

/** How most of its lines end, when it has more than one. */
function endingOf(text: string): string | undefined {
  const windows = text.match(/\r\n/g)?.length ?? 0
  const all = text.match(/\n/g)?.length ?? 0
  return all ? (windows * 2 > all ? 'Windows' : 'Unix') : undefined
}

function split(text: string): Lines {
  if (!text) return { lines: [], ended: true }
  const lines = text.split(/\r\n|\n|\r/)
  const ended = lines.at(-1) === ''
  if (ended) lines.pop()
  return { lines, ended }
}

export function diffText(
  before: string,
  after: string,
  { ignoreSpaces, ignoreCase }: DiffOptions,
  names: [string, string] = ['a/text.txt', 'b/text.txt'],
): TextDiff {
  const key = (line: string) => {
    const spaced = ignoreSpaces ? line.replace(/\s+/g, ' ').trim() : line
    return ignoreCase ? spaced.toLowerCase() : spaced
  }
  const wordKey = (word: string) => {
    if (ignoreSpaces && !word.trim()) return ' '
    return ignoreCase ? word.toLowerCase() : word
  }
  const [a, b] = [split(before), split(after)]
  const ops = compare(a.lines.map(key), b.lines.map(key))

  const exactly = !ignoreSpaces && !ignoreCase
  const endDiffers = a.ended !== b.ended && a.lines.length > 0 && b.lines.length > 0
  const [rawA, rawB] = [rawLines(before), rawLines(after)]
  // a last line without its line break is another line than the same words with one
  const rawKeys = ({ lines, ended }: Lines) =>
    lines.map((line, i) => key(line) + (!ended && i === lines.length - 1 ? '\0' : ''))
  const plain = !/\r/.test(before + after) && a.ended && b.ended
  const patch = unified(plain ? ops : compare(rawKeys(rawA), rawKeys(rawB)), rawA, rawB, names)

  const rows: DiffRow[] = []
  let removed: Op[] = []
  let added: Op[] = []
  const counts = { added: 0, removed: 0, changed: 0 }
  const whole = (from: Lines, line: number, changed: boolean) => ({
    line: line + 1,
    parts: [{ text: from.lines[line], changed }],
  })
  const flush = () => {
    const pairs = Math.min(removed.length, added.length)
    for (let i = 0; i < pairs; i++) {
      const [l, r] = [removed[i].left, added[i].right]
      // only when the texts were too different to line up one by one
      if (key(a.lines[l]) === key(b.lines[r])) {
        rows.push({ kind: 'same', left: whole(a, l, false), right: whole(b, r, false) })
        continue
      }
      counts.changed++
      const made = compareWords(a.lines[l], b.lines[r], wordKey)
      rows.push({
        kind: 'change',
        left: { line: l + 1, parts: made.left },
        right: { line: r + 1, parts: made.right },
      })
    }
    for (const { left } of removed.slice(pairs)) {
      rows.push({ kind: 'remove', left: whole(a, left, false) })
    }
    for (const { right } of added.slice(pairs)) {
      rows.push({ kind: 'add', right: whole(b, right, false) })
    }
    counts.removed += removed.length - pairs
    counts.added += added.length - pairs
    removed = []
    added = []
  }
  for (const op of ops) {
    if (op.kind === 'remove') removed.push(op)
    else if (op.kind === 'add') added.push(op)
    else {
      flush()
      rows.push({ kind: 'same', left: whole(a, op.left, false), right: whole(b, op.right, false) })
    }
  }
  flush()

  const none = !counts.added && !counts.removed && !counts.changed
  let note: string | undefined
  const [ends, otherEnds] = [endingOf(before), endingOf(after)]
  const endings = Boolean(ends && otherEnds && ends !== otherEnds)
  if (!exactly || before === after) note = undefined
  else if (none) {
    note = endings
      ? `Every line is the same, but the first uses ${ends} line endings and the second ${otherEnds} ones.`
      : endDiffers
        ? 'Every line is the same, but only one of them ends with a line break.'
        : 'Every line is the same, but the two use different line endings.'
  } else if (endings) {
    note = `The line endings differ too: ${ends} in the first and ${otherEnds} in the second. The patch changes every line for that reason.`
  }
  return { rows, ...counts, patch, note }
}
