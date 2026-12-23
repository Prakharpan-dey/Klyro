import { sentencesOf } from '@/ops/text/words'

/**
 * Reading text aloud with the voices on the device, and only those.
 *
 * Browsers also offer voices that send the text to a company's server to be
 * spoken. They mark which ones do not (`localService`), and with no voice given
 * they pick one by themselves, so a voice is always given here or nothing is said.
 */

export type DeviceVoice = Pick<
  SpeechSynthesisVoice,
  'name' | 'lang' | 'localService' | 'voiceURI' | 'default'
>

const main = (lang: string) => lang.toLowerCase().split(/[-_]/)[0]

/** The voices that work without the network, those for `lang` first. */
export function deviceVoices<V extends DeviceVoice>(all: V[], lang: string): V[] {
  const rank = (voice: V) =>
    voice.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()
      ? 0
      : main(voice.lang) === main(lang)
        ? 1
        : 2
  return all
    .filter((voice) => voice.localService === true)
    .map((voice, i) => ({ voice, i }))
    .sort(
      (a, b) =>
        rank(a.voice) - rank(b.voice) ||
        (rank(a.voice) === 2 ? a.voice.lang.localeCompare(b.voice.lang) : 0) ||
        Number(b.voice.default) - Number(a.voice.default) ||
        a.i - b.i,
    )
    .map(({ voice }) => voice)
}

const SCRIPTS: [RegExp, string][] = [
  // kana comes before Han, since Japanese uses both
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, 'ja'],
  [/\p{Script=Hangul}/gu, 'ko'],
  [/\p{Script=Han}/gu, 'zh'],
  [/\p{Script=Devanagari}/gu, 'hi'],
  [/\p{Script=Bengali}/gu, 'bn'],
  [/\p{Script=Gurmukhi}/gu, 'pa'],
  [/\p{Script=Gujarati}/gu, 'gu'],
  [/\p{Script=Oriya}/gu, 'or'],
  [/\p{Script=Tamil}/gu, 'ta'],
  [/\p{Script=Telugu}/gu, 'te'],
  [/\p{Script=Kannada}/gu, 'kn'],
  [/\p{Script=Malayalam}/gu, 'ml'],
  [/\p{Script=Arabic}/gu, 'ar'],
  [/\p{Script=Hebrew}/gu, 'he'],
  [/\p{Script=Cyrillic}/gu, 'ru'],
  [/\p{Script=Greek}/gu, 'el'],
  [/\p{Script=Thai}/gu, 'th'],
]

/** The language the letters point to; none for Latin letters, which many share. */
export function scriptLanguage(text: string): string | undefined {
  const start = text.slice(0, 2000)
  const letters = start.match(/\p{L}/gu)?.length ?? 0
  for (const [script, lang] of SCRIPTS) {
    const share = (start.match(script)?.length ?? 0) / (letters || 1)
    // a little kana among many Han signs is still Japanese
    if (share > (lang === 'ja' ? 0.1 : 0.4)) return lang
  }
}

/** Longest piece given to the browser at once; some stop in the middle of long ones. */
const LONGEST = 220

/** Text in pieces of a sentence or so, broken between words where a sentence is long. */
export function speechParts(text: string): string[] {
  const parts: string[] = []
  // a line of dashes would be read out, or make some voices hang
  const add = (part: string) => {
    if (/[\p{L}\p{N}]/u.test(part)) parts.push(part)
  }
  for (const { sentence } of sentencesOf(text)) {
    let rest = sentence.replace(/\s+/g, ' ').trim()
    while (rest.length > LONGEST) {
      const space = rest.lastIndexOf(' ', LONGEST)
      let end = space > LONGEST / 2 ? space : LONGEST
      // never between the two halves of one sign
      if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--
      add(rest.slice(0, end).trim())
      rest = rest.slice(end).trim()
    }
    add(rest)
  }
  return parts
}

export interface Spoken {
  voice: DeviceVoice
  rate: number
  pitch?: number
}

interface Synth<U> {
  speak: (utterance: U) => void
  cancel: () => void
}

/** What an utterance needs; the browser's own class has it. */
interface Sayable {
  voice: unknown
  lang: string
  rate: number
  pitch: number
  onend: ((event: never) => void) | null
  onerror: ((event: never) => void) | null
}

/** Reads parts one after another. Built around the browser's parts so it can be tested. */
export function createReader<U extends Sayable>(synth: Synth<U>, make: (text: string) => U) {
  // cancelling also ends the utterance, which must not start the next one
  let run = 0
  // held on to, or some browsers forget it and never say that it ended
  let current: U | undefined

  const stop = () => {
    run++
    current = undefined
    synth.cancel()
  }

  const read = (
    parts: string[],
    from: number,
    how: Spoken,
    on: { part: (index: number) => void; end: (problem?: string) => void },
  ) => {
    stop()
    if (how.voice?.localService !== true) {
      on.end('That voice is not on this device, so it was not used')
      return
    }
    const own = run
    const say = (index: number) => {
      if (own !== run) return
      if (index >= parts.length) {
        current = undefined
        on.end()
        return
      }
      const next = make(parts[index])
      next.voice = how.voice
      next.lang = how.voice.lang
      next.rate = how.rate
      next.pitch = how.pitch ?? 1
      next.onend = () => say(index + 1)
      next.onerror = () => {
        if (own !== run) return
        run++
        on.end('The browser stopped reading. Try again, or another voice')
      }
      current = next
      on.part(index)
      synth.speak(next)
    }
    say(from)
  }

  return { read, stop, speaking: () => current !== undefined }
}
