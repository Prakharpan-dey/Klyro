import { sentencesOf, wordsOf } from '../words'

export interface AnalyzeOptions {
  /** leave out "the", "and" and the like */
  skipCommon: boolean
}

export interface Tally {
  text: string
  count: number
  /** of all the words, from 0 to 1 */
  share: number
}

export interface Reading {
  /** Flesch reading ease: 100 is very easy, 0 very hard */
  ease: number
  /** years of school in the United States */
  grade: number
  label: string
}

export interface Analysis {
  words: number
  different: number
  sentences: number
  perSentence: number
  perWord: number
  longest: string
  top: Tally[]
  phrases: Tally[]
  /** the same word twice in a row, which is nearly always a slip */
  doubled: { word: string; line: number; around: string }[]
  doubledTotal: number
  long: { words: number; line: number; text: string }[]
  longTotal: number
  /** for English only: the sum was made for it and means nothing elsewhere */
  reading?: Reading
}

const LONG_SENTENCE = 30
const SHOWN = 100

const list = (words: string) => new Set(words.split(' '))
const ENGLISH = list(
  "a about after all also am an and any are as at be because been before being but by can could did do does down each even every few for from had has have he her here hers him his how i i'm i've if in into is isn't it it's its just let like may me might more most much must my no nor not now of off on once one only or other our out over own per same shall she should so some such than that that's the their them then there these they this those though through to too under until up upon us very was we were what when where which while who whom whose why will with would yet you your",
)
const HINDI = list(
  'और का के की को से में पर है हैं था थे थी थीं हो होता होती होते हुआ हुई हुए यह ये वह वे इस उस इन उन जो कि तो भी ही ने एक या अगर लेकिन मगर तथा एवं कर करना करने किया किए गया गई गए जा रहा रही रहे अपने अपना अपनी मैं हम आप तुम मेरा मेरे मेरी हमारे आपके लिए साथ तक बाद जब तब कुछ सब बहुत नहीं न मत क्या कौन कैसे क्यों',
)

const same = (word: string) => word.toLowerCase().replaceAll('’', "'")
const isNumber = (word: string) => !/\p{L}/u.test(word)

const best = (tally: Map<string, number>, total: number, least: number): Tally[] =>
  [...tally]
    .filter(([, count]) => count >= least)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, SHOWN)
    .map(([text, count]) => ({ text, count, share: count / total }))

/** Syllables by the usual rules of thumb; right for about nine English words in ten. */
export function syllables(word: string): number {
  const plain = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '')
  if (!plain) return 1
  if (plain.length <= 3) return 1
  const heard = plain
    .replace(/eau/g, 'o')
    .replace(/(?:[^laeiouy]es|[^dt]ed|[^laeiouy]e)$/, (end) => end[0])
    .replace(/^y/, '')
  return heard.match(/[aeiouy]{1,2}/g)?.length || 1
}

const EASE: [number, string][] = [
  [90, 'Very easy'],
  [80, 'Easy'],
  [70, 'Fairly easy'],
  [60, 'Plain English'],
  [50, 'Fairly hard'],
  [30, 'Hard'],
  [-Infinity, 'Very hard'],
]

export function analyzeText(text: string, { skipCommon }: AnalyzeOptions): Analysis {
  const tally = new Map<string, number>()
  const phrases = new Map<string, number>()
  const doubled: Analysis['doubled'] = []
  const long: Analysis['long'] = []
  let doubledTotal = 0
  let longTotal = 0
  let words = 0
  let letters = 0
  let common = 0
  let latin = 0
  let beats = 0
  let sentences = 0
  let longest = ''

  // line numbers are asked for in order, so one pass over the text finds them all
  let line = 1
  let reached = 0
  const lineAt = (index: number) => {
    for (; reached < index; reached++) {
      if (text[reached] === '\n' || (text[reached] === '\r' && text[reached + 1] !== '\n')) line++
    }
    return line
  }

  let lastWord = ''
  let lastEnd = 0
  for (const { sentence, index } of sentencesOf(text)) {
    sentences++
    const inside: string[] = []
    for (const { word, index: at } of wordsOf(sentence)) {
      const key = same(word)
      const from = index + at
      words++
      letters += [...word].length
      if (word.length > longest.length && !/[/@.]/.test(word)) longest = word
      tally.set(key, (tally.get(key) ?? 0) + 1)
      if (ENGLISH.has(key)) common++
      if (/^[a-z]/i.test(word)) latin++
      beats += syllables(word)
      // in Hindi and others saying a word twice is grammar, so this is for Latin letters
      if (
        key === lastWord &&
        /^\p{Script=Latin}/u.test(word) &&
        /^\s+$/.test(text.slice(lastEnd, from))
      ) {
        doubledTotal++
        if (doubled.length < SHOWN) {
          const [before] = /(?:\S+\s+){0,4}\S*$/.exec(
            text.slice(Math.max(0, lastEnd - 60), lastEnd),
          )!
          const [after] = /^\S*(?:\s+\S+){0,4}/.exec(text.slice(lastEnd, from + word.length + 40))!
          const around = before + after
          doubled.push({ word, line: lineAt(from), around: around.replace(/\s+/g, ' ').trim() })
        }
      }
      lastWord = key
      lastEnd = from + word.length
      inside.push(key)
    }
    for (const size of [2, 3]) {
      for (let i = 0; i + size <= inside.length; i++) {
        const some = inside.slice(i, i + size)
        const edges = [some[0], some[size - 1]]
        if (some.some(isNumber)) continue
        if (skipCommon && edges.some((each) => ENGLISH.has(each) || HINDI.has(each))) continue
        const phrase = some.join(' ')
        phrases.set(phrase, (phrases.get(phrase) ?? 0) + 1)
      }
    }
    if (inside.length > LONG_SENTENCE) {
      longTotal++
      if (long.length < SHOWN) {
        const start = index + (sentence.length - sentence.trimStart().length)
        long.push({ words: inside.length, line: lineAt(start), text: sentence.trim() })
      }
    }
  }

  const wanted = skipCommon
    ? new Map([...tally].filter(([word]) => !ENGLISH.has(word) && !HINDI.has(word)))
    : tally
  const english = words >= 30 && latin / words > 0.8 && common / words > 0.2
  const ease = 206.835 - 1.015 * (words / sentences) - 84.6 * (beats / words)
  return {
    words,
    different: tally.size,
    sentences,
    perSentence: sentences ? words / sentences : 0,
    perWord: words ? letters / words : 0,
    longest,
    top: best(wanted, words, 1),
    phrases: best(phrases, words, 2),
    doubled,
    doubledTotal,
    long: long.sort((a, b) => b.words - a.words),
    longTotal,
    reading: english
      ? {
          ease,
          grade: 0.39 * (words / sentences) + 11.8 * (beats / words) - 15.59,
          label: EASE.find(([from]) => ease >= from)![1],
        }
      : undefined,
  }
}
