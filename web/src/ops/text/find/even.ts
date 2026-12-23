/** Text evened out for searching, with the way back to where each sign stood. */
export interface Evened {
  text: string
  /** the place of each sign in the original, and one more for the end */
  at: (index: number) => number
}

/** Signs nobody sees. They can stand in the middle of a name and keep it from being found. */
const UNSEEN =
  /\u034f|\u200d|[\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/
// oxlint-disable-next-line no-control-regex -- plain ASCII
const PLAIN = /^[\x00-\x7f]*$/

const digitOf = (char: string): string | undefined => {
  if (!/\p{Nd}/u.test(char)) return undefined
  // digits come in tens, so the first of the ten is found by going back
  let code = char.codePointAt(0)!
  let value = 0
  while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(code - 1))) {
    code--
    value++
  }
  // some alphabets have two sets of ten side by side
  const known = char.normalize('NFKC')
  return /^\d$/.test(known) ? known : String(value)
}

const known = new Map<string, string>()
function evenSign(char: string): string {
  let made = known.get(char)
  if (made === undefined) {
    made =
      digitOf(char) ??
      (/[^\S\r\n\t]/.test(char)
        ? ' '
        : /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/.test(char)
          ? '-'
          : /[\uff01-\uff5e]/.test(char)
            ? String.fromCharCode(char.charCodeAt(0) - 0xfee0)
            : char)
    known.set(char, made)
  }
  return made
}

function build(text: string, make: (char: string, i: number) => string | [string, number]): Evened {
  const parts: string[] = []
  const places: number[] = []
  for (let i = 0; i < text.length;) {
    const char = String.fromCodePoint(text.codePointAt(i)!)
    const made = char < '\x80' && char !== '\\' ? make(char, i) : make(char, i)
    const [put, size] = typeof made === 'string' ? [made, char.length] : made
    for (let j = 0; j < put.length; j++) places.push(i)
    parts.push(put)
    i += size
  }
  places.push(text.length)
  return { text: parts.join(''), at: (index) => places[index] }
}

/** Any digits as 0 to 9, any space as a space, any dash as -, and no unseen signs. */
export function evenOut(text: string): Evened {
  if (PLAIN.test(text)) return { text, at: (index) => index }
  return build(text, (char) => (char < '\x80' ? char : UNSEEN.test(char) ? '' : evenSign(char)))
}

/** Marks that change how a letter looks and not which name it is. */
// oxlint-disable-next-line no-misleading-character-class -- marks on their own are what is meant
const LOOSE = /[\u0300-\u036f\u0591-\u05c7\u0640\u064b-\u065f\u0670\u093c]/g
const APART: Record<string, string> = {
  ø: 'o',
  đ: 'd',
  ł: 'l',
  æ: 'ae',
  œ: 'oe',
  ð: 'd',
  þ: 'th',
  ħ: 'h',
}
const folded = new Map<string, string>()

function foldSign(char: string): string {
  let made = folded.get(char)
  if (made === undefined) {
    made = UNSEEN.test(char)
      ? ''
      : /[\u02b9-\u02bf\u2018\u2019\u00b4\u2032]/.test(char)
        ? "'"
        : evenSign(char)
            .normalize('NFKD')
            // by way of capitals, or ß and ς would not be ss and σ
            .toUpperCase()
            .toLowerCase()
            .normalize('NFKD')
            .replace(LOOSE, '')
            .replace(/[øđłæœðþħ]/g, (letter) => APART[letter])
    folded.set(char, made)
  }
  return made
}

/** The same without capitals and accents, for finding a name however it is written. */
export function foldText(text: string): Evened {
  return build(text, (char, i) => {
    if (char === '\\') {
      // JSON may hold é as \u00e9
      const code = /^\\u([\da-f]{4})/i.exec(text.slice(i, i + 6))?.[1]
      if (code) return [foldSign(String.fromCharCode(parseInt(code, 16))), 6]
      return char
    }
    // links hold a space as %20
    if (char === '%' && text.startsWith('%20', i)) return [' ', 3]
    return foldSign(char)
  })
}
