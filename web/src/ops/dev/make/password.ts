import { pick, pickFrom, shuffle } from './chance'

export interface PasswordOptions {
  length: number
  capitals: boolean
  small: boolean
  digits: boolean
  signs: boolean
  /** leave out letters that are taken for each other: I l 1 O 0 */
  clear: boolean
}

const SETS = {
  capitals: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  small: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  signs: '!@#$%^&*()-_=+[]{};:,.?/',
}

function setsOf(options: PasswordOptions): string[] {
  return (['capitals', 'small', 'digits', 'signs'] as const)
    .filter((name) => options[name])
    .map((name) => (options.clear ? SETS[name].replace(/[Il1O0]/g, '') : SETS[name]))
}

export function makePassword(options: PasswordOptions): string {
  const sets = setsOf(options)
  if (!sets.length) throw new Error('Choose at least one kind of character')
  if (options.length < sets.length) {
    throw new Error(`${sets.length} kinds of character need at least ${sets.length} places`)
  }
  const all = sets.join('')
  // drawn afresh until each kind is there, which keeps every such password equally likely
  if (options.length > sets.length * 2) {
    for (;;) {
      const made = Array.from({ length: options.length }, () => pickFrom(all)).join('')
      if (sets.every((set) => [...set].some((c) => made.includes(c)))) return made
    }
  }
  const made = sets.map((set) => pickFrom(set))
  while (made.length < options.length) made.push(pickFrom(all))
  return shuffle(made).join('')
}

/** How many there are to choose from, in powers of two. */
export function passwordBits(options: PasswordOptions): number {
  const sizes = setsOf(options).map((set) => set.length)
  const total = sizes.reduce((sum, n) => sum + n, 0)
  if (!total) return 0
  // those missing one kind or more are never made, so they do not count
  let share = 0
  for (let skip = 0; skip < 1 << sizes.length; skip++) {
    let left = total
    let sign = 1
    sizes.forEach((n, i) => {
      if (skip & (1 << i)) {
        left -= n
        sign = -sign
      }
    })
    share += sign * (left / total) ** options.length
  }
  return Math.max(
    0,
    options.length * Math.log2(total) + Math.log2(Math.max(share, Number.MIN_VALUE)),
  )
}

export interface PhraseOptions {
  words: number
  between: string
  capitals: boolean
  /** put a digit after one of the words, for sites that insist */
  digit: boolean
}

export function makePhrase(list: string[], options: PhraseOptions): string {
  const words = Array.from({ length: options.words }, () => pickFrom(list)).map((word) =>
    options.capitals ? word[0].toUpperCase() + word.slice(1) : word,
  )
  if (options.digit) words[pick(words.length)] += pick(10)
  return words.join(options.between)
}

export const phraseBits = ({ words, digit }: PhraseOptions, listed: number) =>
  words * Math.log2(listed) + (digit ? Math.log2(words * 10) : 0)

export const makePin = (length: number) => Array.from({ length }, () => pick(10)).join('')

export interface Strength {
  label: 'Weak' | 'Fair' | 'Strong' | 'Very strong'
  text: string
}

/** Someone with stolen password hashes and fast hardware tries about this many a second. */
const GUESSES = 1e11

export function strength(bits: number): Strength {
  const label = bits < 45 ? 'Weak' : bits < 65 ? 'Fair' : bits < 90 ? 'Strong' : 'Very strong'
  // on average half of them have to be tried
  const seconds = 2 ** (bits - 1) / GUESSES
  const steps: [number, string][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [365.25, 'day'],
    [1000, 'year'],
    [1000, 'thousand year'],
    [1000, 'million year'],
  ]
  if (seconds < 1) return { label, text: 'guessed in under a second' }
  let left = seconds
  for (const [size, name] of steps) {
    if (left < size) {
      const n = Math.round(left)
      return {
        label,
        text: `about ${n} ${name}${n === 1 && !name.includes(' ') ? '' : 's'} to guess`,
      }
    }
    left /= size
  }
  return { label, text: 'billions of years to guess' }
}
