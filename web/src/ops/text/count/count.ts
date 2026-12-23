import { trimLink } from '../find/detect'
import { isUnspaced, paragraphsOf, sentencesOf, wordsOf } from '../words'

export interface Counts {
  words: number
  /** as a reader sees them: an emoji or an accented letter is one */
  characters: number
  /** without spaces and line breaks */
  solid: number
  sentences: number
  paragraphs: number
  lines: number
  bytes: number
  readSeconds: number
  speakSeconds: number
  limits: Limit[]
}

export interface Limit {
  name: string
  used: number
  most: number
  /** how the place itself counts, where that differs */
  note?: string
}

/** Words a minute, silently and aloud: usual figures for adults reading English. */
export const READ_PACE = 238
export const SPEAK_PACE = 150
/** The same for scripts counted in signs. */
const READ_SIGNS = 500
const SPEAK_SIGNS = 260

// oxlint-disable-next-line no-control-regex -- plain ASCII, one sign to a code
const PLAIN = /^[\x00-\x7f]*$/

/** What people see as single characters. A line break counts as one. */
export function countCharacters(text: string): number {
  const parts = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  let count = 0
  text.split(/\r\n|\n|\r/).forEach((line, i) => {
    if (i) count++
    // most lines need no help, and asking the browser for each sign is slow
    if (PLAIN.test(line)) count += line.length
    else for (const _ of parts.segment(line)) count++
  })
  return count
}

/** Endings that make a name an address without http in front; X links those too. */
const DOMAINS =
  'com|org|net|edu|gov|io|co|in|uk|us|de|fr|eu|es|it|nl|ca|au|jp|br|ru|cn|ch|se|no|info|biz|me|tv|dev|app|ai|xyz|online|site|shop|blog|news|tech|cloud|page|store|live|wiki'
const X_LINK = new RegExp(
  String.raw`https?:\/\/[\x21-\x7e]+|(?<![@\w.-])(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.){1,5}(?:${DOMAINS})(?![\w-])(?:[/?#][\x21-\x7e]*)?`,
  'gi',
)

/** X counts a link as 23, an emoji as two, and Chinese, Japanese and Korean signs as two. */
export function countForX(text: string): number {
  let links = 0
  const rest = text
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(X_LINK, (found) => {
      links++
      // the bracket or full stop after a link is text again
      return found.slice(trimLink(found).length)
    })
  const parts = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  let count = links * 23
  for (const { segment } of parts.segment(rest)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(segment)) {
      // © and the like are ordinary signs until they are drawn as pictures
      if (segment.length > 1 || !/[\u00a9\u00ae\u2010-\u201f\u2032-\u2037]/.test(segment)) {
        count += 2
        continue
      }
    }
    for (const char of segment) {
      const code = char.codePointAt(0)!
      const light =
        code <= 4351 ||
        (code >= 8192 && code <= 8205) ||
        (code >= 8208 && code <= 8223) ||
        (code >= 8242 && code <= 8247)
      count += light ? 1 : 2
    }
  }
  return count
}

const GSM =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€\f]*$/
const GSM_LONG = /[\^{}\\[~\]|€\f]/

/** A text message holds 160 plain letters, or 70 once one sign is outside the old set. */
export function smsParts(given: string): { parts: number; used: number; most: number } {
  const text = given.replace(/\r\n/g, '\n')
  const plain = GSM.test(text)
  const [alone, each] = plain ? [160, 153] : [70, 67]
  // a sign that takes two places, such as € or an emoji, cannot be split over two messages
  const sizes = Array.from(text, (char) => (plain ? 1 + Number(GSM_LONG.test(char)) : char.length))
  const used = sizes.reduce((sum, size) => sum + size, 0)
  if (used <= alone) return { parts: Number(used > 0), used, most: alone }
  let parts = 1
  let filled = 0
  for (const size of sizes) {
    if (filled + size > each) {
      parts++
      filled = 0
    }
    filled += size
  }
  return { parts, used, most: used + each - filled }
}

export function countText(text: string): Counts {
  let words = 0
  let spaced = 0
  let signs = 0
  for (const { word } of wordsOf(text)) {
    words++
    if (isUnspaced(word)) signs += [...word].length
    else spaced++
  }
  let sentences = 0
  for (const _ of sentencesOf(text)) sentences++
  const characters = countCharacters(text)
  // the limits only matter near them, and a long text is far past all of them
  const short = text.slice(0, 20_000)
  const cut = text.length > short.length
  const sms = smsParts(short)
  const limits: Limit[] = [
    {
      name: 'X post',
      used: cut ? characters : countForX(short),
      most: 280,
      note: 'A link counts as 23, an emoji or a Chinese sign as 2',
    },
    {
      name: 'Text message',
      used: cut ? characters : sms.used,
      most: cut ? 160 : sms.most,
      note: cut || sms.parts < 2 ? undefined : `Sent as ${sms.parts} messages`,
    },
    {
      name: 'Page title in search',
      used: characters,
      most: 60,
      note: 'About; search cuts by width',
    },
    { name: 'Description in search', used: characters, most: 160, note: 'About, as above' },
    { name: 'Instagram caption', used: characters, most: 2200 },
    { name: 'LinkedIn post', used: characters, most: 3000 },
    { name: 'YouTube title', used: characters, most: 100 },
    { name: 'Bluesky post', used: characters, most: 300 },
  ]
  return {
    words,
    characters,
    solid: countCharacters(text.replace(/\s+/g, '')),
    sentences,
    paragraphs: paragraphsOf(text).length,
    lines: text ? text.split(/\r\n|\n|\r/).length - Number(/[\r\n]$/.test(text)) : 0,
    bytes: new TextEncoder().encode(text).length,
    readSeconds: Math.round((spaced / READ_PACE + signs / READ_SIGNS) * 60),
    speakSeconds: Math.round((spaced / SPEAK_PACE + signs / SPEAK_SIGNS) * 60),
    limits,
  }
}
