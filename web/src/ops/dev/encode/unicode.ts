/** What is really in a piece of text, one code point at a time. */

export interface CharacterInfo {
  char: string
  /** e.g. "U+00E9" */
  code: string
  kind: string
  utf8: string
  html: string
  js: string
  /** its name, when it is one that cannot be seen */
  hidden?: string
}

/** Characters that show as nothing, or as an ordinary space. */
const HIDDEN: Record<number, string> = {
  0x00a0: 'No-break space',
  0x00ad: 'Soft hyphen',
  0x034f: 'Combining grapheme joiner',
  0x061c: 'Arabic letter mark',
  0x115f: 'Hangul filler',
  0x1160: 'Hangul filler',
  0x180e: 'Mongolian vowel separator',
  0x2000: 'En quad',
  0x2001: 'Em quad',
  0x2002: 'En space',
  0x2003: 'Em space',
  0x2004: 'Three-per-em space',
  0x2005: 'Four-per-em space',
  0x2006: 'Six-per-em space',
  0x2007: 'Figure space',
  0x2008: 'Punctuation space',
  0x2009: 'Thin space',
  0x200a: 'Hair space',
  0x200b: 'Zero width space',
  0x200c: 'Zero width non-joiner',
  0x200d: 'Zero width joiner',
  0x200e: 'Left-to-right mark',
  0x200f: 'Right-to-left mark',
  0x2028: 'Line separator',
  0x2029: 'Paragraph separator',
  0x202a: 'Left-to-right embedding',
  0x202b: 'Right-to-left embedding',
  0x202c: 'End of direction change',
  0x202d: 'Left-to-right override',
  0x202e: 'Right-to-left override',
  0x202f: 'Narrow no-break space',
  0x205f: 'Mathematical space',
  0x2060: 'Word joiner',
  0x2061: 'Invisible function mark',
  0x2062: 'Invisible times',
  0x2063: 'Invisible comma',
  0x2064: 'Invisible plus',
  0x2066: 'Left-to-right isolate',
  0x2067: 'Right-to-left isolate',
  0x2068: 'First strong isolate',
  0x2069: 'End of isolate',
  0x2800: 'Blank braille pattern',
  0x3000: 'Ideographic space',
  0x3164: 'Hangul filler',
  0xfeff: 'Byte-order mark',
  0xffa0: 'Hangul filler',
}

const KINDS: [RegExp, string][] = [
  [/\p{Lu}/u, 'Capital letter'],
  [/\p{Ll}/u, 'Small letter'],
  [/\p{L}/u, 'Letter'],
  [/\p{M}/u, 'Mark on another letter'],
  [/\p{Nd}/u, 'Digit'],
  [/\p{N}/u, 'Number'],
  [/\p{P}/u, 'Punctuation'],
  [/\p{Zs}/u, 'Space'],
  [/\p{Extended_Pictographic}/u, 'Emoji'],
  [/\p{S}/u, 'Symbol'],
  [/\p{Cc}/u, 'Control'],
  [/\p{Cf}/u, 'Formatting'],
  [/\p{Cs}/u, 'Half of an emoji code'],
  [/\p{Co}/u, 'Private use'],
]

const CONTROLS =
  'Null,Start of heading,Start of text,End of text,End of transmission,Enquiry,Acknowledge,Bell,Backspace,Tab,Line feed,Vertical tab,Form feed,Carriage return,Shift out,Shift in,Data link escape,Device control 1,Device control 2,Device control 3,Device control 4,Negative acknowledge,Synchronous idle,End of block,Cancel,End of medium,Substitute,Escape,File separator,Group separator,Record separator,Unit separator'.split(
    ',',
  )

function hiddenName(code: number): string | undefined {
  if (code < 32) return CONTROLS[code]
  if (code === 127) return 'Delete'
  if (code > 127 && code < 160) return 'Control character'
  if (code >= 0xfe00 && code <= 0xfe0f) return 'Variation selector'
  if (code >= 0xe0100 && code <= 0xe01ef) return 'Variation selector'
  if (code >= 0xe0000 && code <= 0xe007f) return 'Invisible tag letter'
  if (code >= 0x180b && code <= 0x180f && code !== 0x180e) return 'Mongolian variation selector'
  if (HIDDEN[code]) return HIDDEN[code]
  // the rest that only steers how text is shown, except the Arabic signs that can be seen
  const seen = /[\u0600-\u0605\u06DD\u070F\u0890\u0891\u08E2\u{110BD}\u{110CD}]/u
  const char = String.fromCodePoint(code)
  return /\p{Cf}/u.test(char) && !seen.test(char) ? 'Invisible formatting mark' : undefined
}

export function describe(char: string): CharacterInfo {
  const code = char.codePointAt(0)!
  const digits = code.toString(16).toUpperCase()
  const half = code >= 0xd800 && code <= 0xdfff
  return {
    char,
    code: `U+${digits.padStart(4, '0')}`,
    kind: KINDS.find(([test]) => test.test(char))?.[1] ?? 'Unassigned',
    utf8: half
      ? 'none'
      : Array.from(new TextEncoder().encode(char), (b) =>
          b.toString(16).toUpperCase().padStart(2, '0'),
        ).join(' '),
    html: `&#x${digits};`,
    js: code > 0xffff ? `\\u{${digits}}` : `\\u${digits.padStart(4, '0')}`,
    hidden: hiddenName(code),
  }
}

export interface TextFacts {
  characters: number
  codePoints: number
  bytes: number
  words: number
  lines: number
}

export function textFacts(text: string): TextFacts {
  const split = (granularity: 'grapheme' | 'word') =>
    new Intl.Segmenter(undefined, { granularity }).segment(text)
  let characters = 0
  for (const _ of split('grapheme')) characters++
  let words = 0
  for (const { isWordLike } of split('word')) if (isWordLike) words++
  let codePoints = 0
  for (const _ of text) codePoints++
  return {
    characters,
    codePoints,
    bytes: new TextEncoder().encode(text).length,
    words,
    lines: text ? text.split(/\r\n|\n|\r/).length : 0,
  }
}

/**
 * Joiners hold emoji together and shape Hindi, Persian and other scripts, so
 * there they are part of the writing and not something left behind.
 */
function belongs(points: string[], at: number): boolean {
  const code = points[at].codePointAt(0)!
  const before = points[at - 1] ?? ''
  const after = points[at + 1] ?? ''
  if (code === 0x200d || code === 0x200c) {
    const joins =
      /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Syriac}\p{Script=Mongolian}]/u
    if (joins.test(before)) return true
    // plain digits count as emoji to Unicode, for the sake of keycaps
    const picture = /\p{Extended_Pictographic}/u
    return (
      code === 0x200d &&
      /[\p{Extended_Pictographic}\p{EMod}\uFE0F]/u.test(before) &&
      picture.test(after)
    )
  }
  if (code === 0xfe0e || code === 0xfe0f) {
    return /[\d#*]/.test(before) ? after === '\u20E3' : /\p{Emoji}/u.test(before)
  }
  if (code >= 0xfe00 && code < 0xfe0e)
    return /[\p{Script=Han}\p{Script=Myanmar}\p{Sm}]/u.test(before)
  if (code >= 0x180b && code <= 0x180f && code !== 0x180e)
    return /\p{Script=Mongolian}/u.test(before)
  if (code >= 0xe0100 && code <= 0xe01ef) return /\p{Script=Han}/u.test(before)
  // the flags of England, Scotland and Wales are a black flag and tag letters
  if (code >= 0xe0020 && code <= 0xe007f) {
    let i = at - 1
    while (i >= 0 && points[i].codePointAt(0)! >= 0xe0020 && points[i].codePointAt(0)! <= 0xe007e)
      i--
    return points[i] === '\u{1F3F4}'
  }
  return false
}

export interface HiddenFind {
  name: string
  code: string
  count: number
  /** line and column of the first one */
  line: number
  column: number
}

const ORDINARY = /[\n\r\t]/

/** Every character that cannot be seen and has no business being there. */
export function findHidden(text: string): HiddenFind[] {
  const found = new Map<number, HiddenFind>()
  const points = [...text]
  let line = 1
  let column = 1
  points.forEach((char, at) => {
    const code = char.codePointAt(0)!
    const name = hiddenName(code)
    if (name && !ORDINARY.test(char) && !belongs(points, at)) {
      const known = found.get(code)
      if (known) known.count++
      else found.set(code, { name, code: describe(char).code, count: 1, line, column })
    }
    if (char === '\n') {
      line++
      column = 1
    } else column++
  })
  return [...found.values()]
}

/** The same text without them; spaces of other widths become ordinary ones. */
export function removeHidden(text: string): string {
  const points = [...text]
  return points
    .map((char, at) => {
      if (ORDINARY.test(char) || !hiddenName(char.codePointAt(0)!) || belongs(points, at)) {
        return char
      }
      if (/[\u2028\u2029]/.test(char)) return '\n'
      return /\p{Zs}/u.test(char) ? ' ' : ''
    })
    .join('')
}

/** Words that mix Latin letters with look-alikes from another alphabet. */
export function mixedWords(text: string): string[] {
  const found = new Set<string>()
  for (const [word] of text.matchAll(/[\p{L}\p{M}]+/gu)) {
    const latin = /\p{Script=Latin}/u.test(word)
    if (latin && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) found.add(word)
  }
  return [...found]
}
