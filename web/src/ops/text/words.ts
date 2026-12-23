/**
 * Words and sentences in any language.
 *
 * Most writing puts spaces between words, and there a word is what people and
 * word processors count: "well-known" and "me@example.com" are one each.
 * Chinese, Japanese, Thai and a few others do not, so the browser's own
 * dictionary finds the words in those.
 */

const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const UNSPACED_ALL = new RegExp(UNSPACED.source, 'gu')
export const isUnspaced = (text: string) => UNSPACED.test(text)

const COUNTS = /[\p{L}\p{N}]/u
// a long dash or three dots part two words even without spaces around them
const BETWEEN = /[^\s\u2014\u2026]+/gu
/** Marks that stand around a word and are no part of it. */
const OUTSIDE = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu

let dictionary: Intl.Segmenter | undefined
const wordParts = (text: string) =>
  (dictionary ??= new Intl.Segmenter(undefined, { granularity: 'word' })).segment(text)

/** Every word, without the marks around it, and where it starts. */
export function* wordsOf(text: string): Generator<{ word: string; index: number }> {
  for (const { 0: chunk, index } of text.matchAll(BETWEEN)) {
    if (UNSPACED.test(chunk)) {
      for (const part of wordParts(chunk)) {
        if (part.isWordLike) yield { word: part.segment, index: index + part.index }
      }
    } else if (COUNTS.test(chunk)) {
      const word = chunk.replace(OUTSIDE, '')
      yield { word, index: index + chunk.indexOf(word) }
    }
  }
}

/** Short forms with a full stop that is nearly never the end of a sentence. */
const SHORT =
  /(?:^|[\s(["'“‘])(?:mr|mrs|ms|mx|dr|prof|st|mt|ft|rev|hon|gen|col|maj|capt|lt|sgt|gov|sen|rep|fr|sr|smt|shri|sri|km|messrs|vs|v|e\.g|i\.e|cf|viz|approx|fig|figs|no|nos|vol|vols|pp?|ed|eds|ch|sec|art|डॉ|श्री|प्रो|\p{Lu}|(?:\p{Lu}\.)+\p{Lu})\.\s*$/iu
/** "No." and "p." are short forms only ahead of a number. */
const BEFORE_NUMBER = /(?:^|\s)(?:no|nos|pp?|vol|vols|fig|figs|ch|sec|art|ed|eds)\.\s*$/i
const INITIAL = /(?:^|[\s(["'“‘])\p{L}\.\s*$/u
const CAPITAL_INITIAL = /(?:^|[\s(["'“‘])\p{Lu}\.\s*$/u

function goesOn(before: string, after: string): boolean {
  // the number of an item is no sentence of its own
  if (/^\s*\(?\d{1,3}[.)]\s*$/.test(before)) return true
  const end = before.slice(-24)
  if (!SHORT.test(end)) return false
  if (BEFORE_NUMBER.test(end)) return /^\p{N}/u.test(after)
  // "I." and "a." end a sentence; "J." is somebody's initial
  return !INITIAL.test(end) || (CAPITAL_INITIAL.test(end) && !/(?:^|\s)I\.\s*$/.test(end))
}

const LINES = /[^\r\n\u2028\u2029]+/g
const LIST_ITEM = /^\s*(?:[-*+•·▪◦‣–—>#|]|\(?\d{1,3}[.)]\s|\(?[a-z][.)]\s)/i

/**
 * Lines that belong together. A page or an email breaks a sentence where the
 * line is full; a short line, as in a list or a heading, ends by itself.
 */
function* runsOf(text: string): Generator<{ run: string; index: number }> {
  let from = -1
  let end = 0
  let last = ''
  let longest = 0
  for (const { 0: line, index } of text.matchAll(LINES)) {
    const gap = text.slice(end, index)
    const single = /^(?:\r\n|\n|\r)$/.test(gap)
    // Chinese signs are twice as wide, so a line of them is full with half as many
    const size = last.trim().length + (last.match(UNSPACED_ALL)?.length ?? 0)
    longest = Math.max(longest, size)
    const goes =
      from >= 0 &&
      single &&
      size >= 35 &&
      COUNTS.test(last) &&
      !/[.!?।॥。！？:;]["'”’)\]]*\s*$/.test(last) &&
      !LIST_ITEM.test(line) &&
      // a small letter carries on; a capital may be a name, but is more often a new start
      (/^\s*["'“‘(]?\p{Ll}/u.test(line) ||
        // and in writing without capitals only the length can tell
        (/^\s*["'“‘(]?\p{Lo}/u.test(line) && size >= 50 && size >= longest * 0.7))
    if (!goes) {
      if (from >= 0) yield { run: text.slice(from, end), index: from }
      from = index
      longest = 0
    }
    last = line
    end = index + line.length
  }
  if (from >= 0) yield { run: text.slice(from, end), index: from }
}

let sentenceParts: Intl.Segmenter | undefined

/** Every sentence and where it starts. A line that ends without a full stop is one too. */
export function* sentencesOf(text: string): Generator<{ sentence: string; index: number }> {
  sentenceParts ??= new Intl.Segmenter(undefined, { granularity: 'sentence' })
  for (const { run, index: at } of runsOf(text)) {
    // to the browser every line end is the end of a sentence, so it sees spaces
    const flat = run.replace(/[\r\n]/g, ' ')
    let from = 0
    let held = ''
    const made = (to: number) => ({ sentence: run.slice(from, to), index: at + from })
    for (const { segment, index } of sentenceParts.segment(flat)) {
      if (held && !goesOn(held, segment)) {
        if (COUNTS.test(held)) yield made(index)
        held = ''
      }
      if (!held) from = index
      held += segment
    }
    if (COUNTS.test(held)) yield made(run.length)
  }
}

/** Paragraphs are parted by empty lines, or are simply the lines when there are none. */
export function paragraphsOf(text: string): string[] {
  const blocks = text
    .replace(/\r\n?/g, '\n')
    .split(/\n[^\S\n]*\n\s*/)
    .filter((block) => block.trim())
  if (blocks.length > 1) return blocks
  return Array.from(runsOf(text), ({ run }) => run).filter((run) => run.trim())
}
