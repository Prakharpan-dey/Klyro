/**
 * Which letters are drawn with what. A PDF's own fonts know Latin letters and
 * nothing else; Devanagari, the letters of Hindi, Marathi, Nepali and Sanskrit,
 * and the rupee sign come from a font that is packed into the file.
 */

// WinAnsi covers Latin-1 plus the punctuation word processors insert on their
// own: smart quotes, dashes, the ellipsis, the bullet, daggers and the euro.
// Everything past that has no glyph in a standard font. Keeping the bullet in
// this set matters more than it looks: every converted list is marked with one.
const LATIN = '\\x00-ÿ‘’‚“”„–—†‡•…‰‹›€ƒˆ˜™ŠŒŽšœžŸ'
const HINDI = '\\u0900-\\u097f\\u1cd0-\\u1cf4\\u1cf8\\u1cf9\\ua8e0-\\ua8ff\\u20b9'
/** Unseen, but they decide whether two Hindi letters join; elsewhere they say nothing. */
const JOINERS = '\\u200c\\u200d'

const HAS_HINDI = new RegExp(`[${HINDI}]`)
// the spaces inside a phrase belong to it, so that it is read back in one piece
const PIECES = new RegExp(`[${HINDI}](?:[${HINDI}${JOINERS}]| +(?=[${HINDI}]))*`, 'g')
const NOT_LATIN = new RegExp(`[^${LATIN}]`, 'gu')

export const hasHindi = (text: string) => HAS_HINDI.test(text)

export interface Piece {
  text: string
  hindi: boolean
}

/** Text in stretches that are drawn with one font each. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = []
  let from = 0
  for (const { 0: hindi, index } of text.matchAll(PIECES)) {
    if (index > from) out.push({ text: text.slice(from, index), hindi: false })
    out.push({ text: hindi, hindi: true })
    from = index + hindi.length
  }
  if (from < text.length) out.push({ text: text.slice(from), hindi: false })
  return out
}

/** Places to break, direction marks and control characters: they show nothing. */
// oxlint-disable no-control-regex, no-misleading-character-class
const UNSEEN_MARKS = new RegExp(
  '[\\u0000-\\u0008\\u000e-\\u001f\\u007f-\\u009f\\u00ad\\u200b\\u200e\\u200f\\u2060\\ufe0e\\ufe0f\\ufeff]',
  'g',
)
// oxlint-enable no-control-regex, no-misleading-character-class
const SWAPS: [RegExp, string][] = [
  [/[\u2010\u2011\u2212]/g, '-'],
  [/[\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\v\f]/g, ' '],
  [UNSEEN_MARKS, ''],
]

/** Swaps what the fonts lack but text is full of for what looks or works the same. */
function tidy(text: string): string {
  let out = /[\u0300-\u036f]/.test(text) ? text.normalize('NFC') : text
  for (const [from, to] of SWAPS) out = out.replace(from, to)
  return out
}

/** Leaves out what no font here can draw, and passes on what that was. */
export function keepDrawable(text: string, onDrop?: (lost: string) => void): string {
  return pieces(tidy(text))
    .map((piece) =>
      piece.hindi
        ? piece.text
        : piece.text.replace(NOT_LATIN, (lost) => {
            onDrop?.(lost)
            return ''
          }),
    )
    .join('')
}

/**
 * Hindi letters come in groups that are drawn as one: a line may end between
 * two groups but never inside one. A group is a letter with all that joins it,
 * and the signs above, below and beside it. A Latin letter is its own group.
 */
const LETTER = '[\\u0915-\\u0939\\u0958-\\u095f\\u0978-\\u097f]\\u093c?'
const GROUPS = new RegExp(
  `${LETTER}(?:[${JOINERS}]?\\u094d[${JOINERS}]?${LETTER})*[\\p{M}${JOINERS}]*|[^][\\p{M}${JOINERS}]*`,
  'gu',
)
export const groups = (text: string): string[] => text.match(GROUPS) ?? []

/** How much of a word too long for its line still fits on it; always something. */
export function fits(word: string, measure: (text: string) => number, max: number): number {
  if (!hasHindi(word)) {
    let cut = word.length - 1
    while (cut > 1 && measure(word.slice(0, cut)) > max) cut--
    return cut
  }
  const parts = groups(word)
  let [low, high] = [1, parts.length]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (measure(parts.slice(0, middle).join('')) <= max) low = middle
    else high = middle - 1
  }
  return parts.slice(0, low).join('').length
}

const SCRIPTS = [
  'Arabic',
  'Bengali',
  'Cyrillic',
  'Greek',
  'Gujarati',
  'Gurmukhi',
  'Hebrew',
  'Kannada',
  'Malayalam',
  'Oriya',
  'Sinhala',
  'Tamil',
  'Telugu',
  'Thai',
]
const KINDS: [string, RegExp][] = [
  ...SCRIPTS.map((name): [string, RegExp] => [name, new RegExp(`\\p{Script=${name}}`, 'u')]),
  ['Chinese', /\p{Script=Han}/u],
  ['Japanese', /\p{Script=Hiragana}|\p{Script=Katakana}/u],
  ['Korean', /\p{Script=Hangul}/u],
  ['emoji', /\p{Extended_Pictographic}|\p{Regional_Indicator}/u],
  ['accented letters', /\p{Script=Latin}|\p{M}/u],
]
const UNSEEN = /[\p{Cf}\p{Cc}\p{Variation_Selector}\p{Z}\p{Emoji_Modifier}]/u

/** What kinds of signs these are, and how many; nothing when nobody would miss them. */
export function kindsOf(lost: string): { count: number; names: string } | undefined {
  const signs = [...lost].filter((sign) => !UNSEEN.test(sign))
  if (!signs.length) return undefined
  const names = new Set(
    signs.map((sign) => KINDS.find(([, test]) => test.test(sign))?.[0] ?? 'symbols'),
  )
  return { count: signs.length, names: [...names].join(', ') }
}

export function leftOut(lost: string): string | undefined {
  const kinds = kindsOf(lost)
  if (!kinds) return undefined
  const one = kinds.count === 1
  return `${kinds.count} character${one ? ' was' : 's were'} left out, as the fonts here do not have ${one ? 'it' : 'them'}: ${kinds.names}.`
}
