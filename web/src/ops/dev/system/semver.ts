/** Version numbers (semver.org 2.0.0) and the ranges npm writes for them. */

export interface Version {
  major: number
  minor: number
  patch: number
  /** alpha.1 as ["alpha", 1n]; a date and time in one is longer than a number can hold */
  pre: (string | bigint)[]
  build: string
}

const NUMBER = '0|[1-9]\\d*'
const WORD = '(?:0|[1-9]\\d*|\\d*[a-zA-Z-][\\da-zA-Z-]*)'
const VERSION = new RegExp(
  `^v?(${NUMBER})\\.(${NUMBER})\\.(${NUMBER})(?:-(${WORD}(?:\\.${WORD})*))?(?:\\+([\\da-zA-Z-]+(?:\\.[\\da-zA-Z-]+)*))?$`,
)

const words = (text: string | undefined) =>
  text ? text.split('.').map((part) => (/^\d+$/.test(part) ? BigInt(part) : part)) : []

export function readVersion(text: string): Version {
  const given = text.trim()
  const found = VERSION.exec(given)
  if (!found) {
    const why = !given
      ? 'Type a version first'
      : /^v?\d+(\.\d+)?$/.test(given)
        ? `"${given}" needs three numbers, as in ${given.replace(/^v/, '')}${given.includes('.') ? '.0' : '.0.0'}`
        : /(^|\.)0\d/.test(given)
          ? `"${given}" has a zero in front of a number, which is not allowed`
          : `"${given}" is not a version such as 1.4.2 or 2.0.0-beta.1`
    throw new Error(why)
  }
  const [major, minor, patch] = found.slice(1, 4).map(Number)
  if ([major, minor, patch].some((n) => !Number.isSafeInteger(n))) {
    throw new Error('A number in this version is too large')
  }
  return { major, minor, patch, pre: words(found[4]), build: found[5] ?? '' }
}

export const writeVersion = ({ major, minor, patch, pre, build }: Version) =>
  `${major}.${minor}.${patch}${pre.length ? `-${pre.join('.')}` : ''}${build ? `+${build}` : ''}`

/** Below, equal or above zero. What follows a + makes no difference. */
export function compareVersions(a: Version, b: Version): number {
  const main = a.major - b.major || a.minor - b.minor || a.patch - b.patch
  if (main) return main
  // 1.0.0-beta comes before 1.0.0
  if (!a.pre.length || !b.pre.length) return b.pre.length - a.pre.length
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const [x, y] = [a.pre[i], b.pre[i]]
    if (x === y) continue
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (typeof x === 'bigint' && typeof y === 'bigint') return x < y ? -1 : 1
    // numbers come before words
    if (typeof x !== typeof y) return typeof x === 'bigint' ? -1 : 1
    return x < y ? -1 : 1
  }
  return 0
}

export type Step = 'major' | 'minor' | 'patch'

/** The next version when something breaks, is added, or is fixed. */
export function nextVersion(version: Version, step: Step): Version {
  const { major, minor, patch, pre } = version
  const clean = { pre: [], build: '' }
  // a pre-release only has to lose its ending when it already stands for that step
  if (pre.length && (step === 'patch' || (!patch && (step === 'minor' || !minor)))) {
    return { major, minor, patch, ...clean }
  }
  if (step === 'major') return { major: major + 1, minor: 0, patch: 0, ...clean }
  if (step === 'minor') return { major, minor: minor + 1, patch: 0, ...clean }
  return { major, minor, patch: patch + 1, ...clean }
}

export interface Limit {
  op: '>=' | '>' | '<' | '<=' | '='
  version: Version
}

/** Any one of the lists has to hold, and in it every limit. */
export type Range = Limit[][]

const PARTIAL = new RegExp(
  `^[v=\\s]*(${NUMBER}|[xX*])(?:\\.(${NUMBER}|[xX*])(?:\\.(${NUMBER}|[xX*])(?:-(${WORD}(?:\\.${WORD})*))?(?:\\+[\\da-zA-Z.-]+)?)?)?$`,
)

interface Partial {
  numbers: number[]
  pre: (string | bigint)[]
}

function readPartial(text: string): Partial {
  const found = PARTIAL.exec(text)
  if (!found) throw new Error(`"${text}" is not a version or a part of one`)
  const numbers: number[] = []
  for (const part of found.slice(1, 4)) {
    // nothing counts after the first one left open: 1.x.3 is 1.x
    if (part === undefined || /[xX*]/.test(part)) break
    numbers.push(Number(part))
  }
  return { numbers, pre: numbers.length === 3 ? words(found[4]) : [] }
}

const make = ([major = 0, minor = 0, patch = 0]: number[], pre: Version['pre'] = []): Version => ({
  major,
  minor,
  patch,
  pre,
  build: '',
})
/** Below every release and pre-release of that version. */
const before = (numbers: number[]): Limit => ({ op: '<', version: make(numbers, [0n]) })
const NEVER: Limit[] = [{ op: '<', version: make([], [0n]) }]

function limitsOf(text: string): Limit[] {
  const [, op, rest] = /^(\^|~>?|>=|<=|>|<|=)?\s*(.*)$/.exec(text)!
  const { numbers, pre } = readPartial(rest)
  const [major, minor, patch] = numbers
  const from: Limit = { op: '>=', version: make(numbers, pre) }
  const up = numbers.map((n, i) => (i === numbers.length - 1 ? n + 1 : n))

  if (op === '^') {
    if (!numbers.length) return []
    // up to the next change of the first number that is not zero
    if (major || minor === undefined) return [from, before([major + 1])]
    if (minor || patch === undefined) return [from, before([0, minor + 1])]
    return [from, before([0, 0, patch + 1])]
  }
  if (op?.startsWith('~')) {
    if (!numbers.length) return []
    return [from, before(minor === undefined ? [major + 1] : [major, minor + 1])]
  }
  if (numbers.length === 3) {
    return [{ op: (op as Limit['op']) ?? '=', version: make(numbers, pre) }]
  }
  if (!numbers.length) return op === '>' || op === '<' ? NEVER : []
  if (op === '>') return [{ op: '>=', version: make(up) }]
  if (op === '<') return [before(numbers)]
  if (op === '<=') return [before(up)]
  if (op === '>=') return [from]
  return [from, before(up)]
}

export function readRange(text: string): Range {
  if (!text.trim()) throw new Error('Type a range first, such as ^1.4.0')
  return text.split('||').map((part) => {
    const each = part.trim()
    if (!each) return []
    const ends = /^(\S+)\s+-\s+(\S+)$/.exec(each)
    if (ends) {
      const [from, to] = [readPartial(ends[1]), readPartial(ends[2])]
      const limits: Limit[] = from.numbers.length
        ? [{ op: '>=', version: make(from.numbers, from.pre) }]
        : []
      if (to.numbers.length === 3) limits.push({ op: '<=', version: make(to.numbers, to.pre) })
      else if (to.numbers.length) {
        limits.push(before(to.numbers.map((n, i) => (i === to.numbers.length - 1 ? n + 1 : n))))
      }
      return limits
    }
    // a sign can stand apart from its number: >= 1.2
    return each
      .replace(/(\^|~>?|>=|<=|>|<|=)\s+/g, '$1')
      .split(/\s+/)
      .flatMap(limitsOf)
  })
}

export function inRange(version: Version, range: Range): boolean {
  return range.some((limits) => {
    const holds = limits.every(({ op, version: limit }) => {
      const way = compareVersions(version, limit)
      if (op === '=') return way === 0
      if (op === '>') return way > 0
      if (op === '<') return way < 0
      return op === '>=' ? way >= 0 : way <= 0
    })
    if (!holds || !version.pre.length) return holds
    // a pre-release only counts when the range names one of that same version
    return limits.some(
      ({ version: { major, minor, patch, pre } }) =>
        pre.length > 0 &&
        major === version.major &&
        minor === version.minor &&
        patch === version.patch,
    )
  })
}

export function explainRange(range: Range): string {
  const words = { '>=': 'from', '>': 'above', '<': 'below', '<=': 'up to', '=': 'exactly' }
  const parts = range.map((limits) =>
    limits.length
      ? limits
          .map(({ op, version }) => {
            // the -0 at an upper end only keeps pre-releases of the next version out
            const shown =
              op === '<' && version.pre.join() === '0' ? { ...version, pre: [] } : version
            return `${words[op]} ${writeVersion(shown)}`
          })
          .join(', ')
      : 'any version',
  )
  return parts.join(', or ')
}
