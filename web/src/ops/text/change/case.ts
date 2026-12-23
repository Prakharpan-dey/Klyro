import { sentencesOf } from '../words'

export type CaseStyle =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant'
  | 'dot'
  | 'swap'

export interface CaseOptions {
  style: CaseStyle
  /** in titles and sentences, leave NASA and iPhone alone */
  keepNames: boolean
}

export const CASE_STYLES: { value: CaseStyle; label: string }[] = [
  { value: 'upper', label: 'UPPER CASE' },
  { value: 'lower', label: 'lower case' },
  { value: 'title', label: 'Title Case' },
  { value: 'sentence', label: 'Sentence case' },
  { value: 'swap', label: 'sWAP cASE' },
  { value: 'camel', label: 'camelCase' },
  { value: 'pascal', label: 'PascalCase' },
  { value: 'snake', label: 'snake_case' },
  { value: 'kebab', label: 'kebab-case' },
  { value: 'constant', label: 'CONSTANT_CASE' },
  { value: 'dot', label: 'dot.case' },
]

/** Words a title leaves small unless they open or close it. */
const SMALL = new Set(
  'a an and as at but by en for from if in into nor of off on onto or over per so than the to up via vs with yet'.split(
    ' ',
  ),
)
const WORD = /(?:\p{Lu}\.){2,}|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)*/gu

/** The first letter as a capital; ǆ and ﬁ have a title form of their own. */
const capital = (word: string) => {
  const [first = ''] = word
  const big = first.toUpperCase()
  return (big.length > 1 ? big[0] + big.slice(1).toLowerCase() : big) + word.slice(first.length)
}

/** Capitals after the first letter mean a name: NASA, iPhone, McDonald, PhD. */
const isName = (word: string) => /^.+\p{Lu}/u.test(word)
/** Where most words are in capitals, those say nothing about names. */
function shouted(text: string): boolean {
  if (!/\p{Ll}/u.test(text)) return true
  const words = text.match(WORD) ?? []
  const loud = words.filter((word) => /\p{Lu}\P{Lu}*\p{Lu}/u.test(word)).length
  // "NASA, ESA and JAXA" has its small words in small letters, so there the capitals mean something
  return words.length > 2 && loud * 2 > words.length && !words.some((word) => SMALL.has(word))
}

const small = (word: string, keep: boolean) => (keep && isName(word) ? word : word.toLowerCase())

function titleLine(line: string, keep: boolean): string {
  const words = [...line.matchAll(WORD)]
  return line.replace(WORD, (word, at: number) => {
    const made = small(word, keep)
    if (made !== word.toLowerCase()) return made
    const first = at === words[0].index
    const last = at === words.at(-1)!.index
    // a title starts again after a colon, a dash or a question
    const opens = /[:.!?…—–]["'“‘([]*\s*["'“‘([]*$/.test(line.slice(Math.max(0, at - 6), at))
    const joined = (line[at - 1] === '-') !== (line[at + word.length] === '-')
    if (SMALL.has(made) && !first && !last && !opens && !joined) return made
    // O'Brien and D'Souza, but not Don'T
    return capital(made).replace(
      /^([OD]['’])(\p{L})(?=\p{L}{2})/u,
      (_, start: string, next: string) => start + next.toUpperCase(),
    )
  })
}

/**
 * The browser takes a small letter after a full stop to mean that the sentence
 * goes on, but here the small letters are what is to be put right.
 */
const withStarts = (text: string) =>
  text.replace(
    /(\S{0,20})([.!?]["'”’)\]]*\s+["'“‘([]*)(\p{Ll})/gu,
    (whole, word: string, between: string, letter: string) => {
      const big = letter.toUpperCase()
      const short = /\.|^\W*(?:etc|inc|ltd|co|corp|jr|dept|est|al)$/i.test(word)
      return big.length === letter.length && !(between[0] === '.' && short)
        ? word + between + big
        : whole
    },
  )

function sentenceText(text: string, keepIn: (sentence: string) => boolean): string {
  let made = ''
  let done = 0
  for (const { sentence: found, index } of sentencesOf(withStarts(text))) {
    made += text.slice(done, index)
    const sentence = text.slice(index, index + found.length)
    const keep = keepIn(sentence)
    const lowered = sentence
      .replace(WORD, (word) => small(word, keep))
      // English writes "I" with a capital wherever it stands
      .replace(
        /(?<![\p{L}\p{M}\p{N}.'’-])i(?=(?:['’](?:m|ll|ve|d|re|s))?(?![\p{L}\p{M}\p{N}'’-]|\.\p{L}))/gu,
        'I',
      )
    made += lowered.replace(
      /^([^\p{L}\p{N}]*)([\p{L}\p{M}]+)/u,
      (_, lead: string, word: string) => lead + (keep && isName(word) ? word : capital(word)),
    )
    done = index + sentence.length
  }
  return made + text.slice(done)
}

/** Names taken apart as programmers write them: XMLHttpRequest2 is XML Http Request2. */
export function codeWords(line: string): string[] {
  return (
    line
      .replace(/['’](?=\p{L})/gu, '')
      .replace(
        /(\p{Ll})(\p{Lu})|(\p{N})(?=\p{Lu}\p{Ll})/gu,
        (_, a = '', b = '', digit = '') => `${a}${digit} ${b}`,
      )
      .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  )
}

const JOIN: Partial<Record<CaseStyle, (words: string[]) => string>> = {
  camel: (words) => words.map((word, i) => (i ? capital(word) : word)).join(''),
  pascal: (words) => words.map(capital).join(''),
  snake: (words) => words.join('_'),
  kebab: (words) => words.join('-'),
  constant: (words) => words.join('_').toUpperCase(),
  dot: (words) => words.join('.'),
}

export function changeCase(text: string, { style, keepNames }: CaseOptions): string {
  const join = JOIN[style]
  const lines = (work: (line: string) => string) => text.replace(/[^\r\n]+/g, work)
  if (join) return lines((line) => join(codeWords(line).map((word) => word.toLowerCase())))
  if (style === 'upper') return text.toUpperCase()
  if (style === 'lower') return text.toLowerCase()
  if (style === 'swap') {
    return text.replace(/\p{Lu}|\p{Ll}/gu, (letter) => {
      const lower = letter.toLowerCase()
      return lower === letter ? letter.toUpperCase() : lower
    })
  }
  const all = shouted(text)
  // one line in capitals among others is a heading and not a row of names
  const keep = (line: string) =>
    keepNames && !all && !(shouted(line) && /\p{Lu}\P{L}+\p{Lu}/u.test(line))
  if (style === 'title') return lines((line) => titleLine(line, keep(line)))
  return sentenceText(text, keep)
}
