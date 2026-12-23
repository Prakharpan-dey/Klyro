import type { Pcm } from '../../audio/types'

/** International Morse code, as ITU-R M.1677 lists it, and the accented letters in common use. */
const CODES: Record<string, string> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  0: '-----',
  1: '.----',
  2: '..---',
  3: '...--',
  4: '....-',
  5: '.....',
  6: '-....',
  7: '--...',
  8: '---..',
  9: '----.',
  '.': '.-.-.-',
  ',': '--..--',
  ':': '---...',
  '?': '..--..',
  "'": '.----.',
  '-': '-....-',
  '/': '-..-.',
  '(': '-.--.',
  ')': '-.--.-',
  '"': '.-..-.',
  '=': '-...-',
  '+': '.-.-.',
  '@': '.--.-.',
  '!': '-.-.--',
  '&': '.-...',
  ';': '-.-.-.',
  _: '..--.-',
  $: '...-..-',
  Ä: '.-.-',
  Å: '.--.-',
  É: '..-..',
  Ñ: '--.--',
  Ö: '---.',
  Ü: '..--',
}
const LETTERS = new Map(Object.entries(CODES).map(([letter, code]) => [code, letter]))

export interface MorseResult {
  text: string
  /** signs that Morse code has no code for, each once */
  unknown: string[]
}

export function toMorse(text: string): MorseResult {
  const unknown = new Set<string>()
  const code = (char: string): string => {
    if (Object.hasOwn(CODES, char)) return CODES[char]
    const bare = char.normalize('NFD').replace(/\p{M}/gu, '')
    if (bare !== char && [...bare].every((each) => Object.hasOwn(CODES, each))) {
      return [...bare].map((each) => CODES[each]).join(' ')
    }
    unknown.add(char)
    return ''
  }
  const plain = text
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .toUpperCase()
  const lines = plain.split(/\r\n|\n|\r/).map((line) =>
    line
      .trim()
      .split(/\s+/)
      .map((word) => [...word].map(code).filter(Boolean).join(' '))
      .filter(Boolean)
      .join(' / '),
  )
  return { text: lines.join('\n'), unknown: [...unknown] }
}

export function fromMorse(text: string): MorseResult {
  const unknown = new Set<string>()
  const lines = text.split(/\r\n|\n|\r/).map((line) =>
    line
      .replace(/[·•∙⋅●*]/g, '.')
      .replace(/[−–—‐‑_]/g, '-')
      // a slash, a bar or a wide gap parts words
      .split(/\s*[/|]\s*|\s{3,}/)
      .map((word) =>
        word
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((code) => {
            const letter = LETTERS.get(code)
            if (!letter) unknown.add(code)
            return letter ?? '�'
          })
          .join(''),
      )
      .filter(Boolean)
      .join(' '),
  )
  return { text: lines.join('\n'), unknown: [...unknown] }
}

/** Whether something is Morse code already, to pick the way round. */
export const isMorse = (text: string) =>
  /[.\-·•−–—_]/.test(text) && /^[\s.\-·•∙⋅●*−–—‐‑_/|]+$/.test(text)

export interface MorseSound {
  /** words a minute, PARIS being the word */
  pace: number
  /** pitch in hertz */
  tone: number
}

/** On and off, in units of one dot. */
export function morseBeats(code: string): { on: boolean; units: number }[] {
  const beats: { on: boolean; units: number }[] = []
  const quiet = (units: number) => {
    const last = beats.at(-1)
    if (!last) return
    if (last.on) beats.push({ on: false, units })
    else last.units = Math.max(last.units, units)
  }
  for (const char of code) {
    if (char === '.' || char === '-') {
      beats.push({ on: true, units: char === '.' ? 1 : 3 })
      quiet(1)
    } else quiet(char === ' ' ? 3 : 7)
  }
  if (beats.at(-1)?.on === false) beats.pop()
  return beats
}

const RATE = 22_050
export const secondsOf = (code: string, pace: number) =>
  morseBeats(code).reduce((sum, { units }) => sum + units, 0) * (1.2 / pace)

/** Longest sound worth making: ten minutes are already 26 MB. */
export const MOST_SECONDS = 600

export function morseSound(code: string, { pace, tone }: MorseSound): Pcm {
  const unit = 1.2 / pace
  const beats = morseBeats(code)
  // a little quiet at both ends, or players cut into the first dot
  const lead = Math.round(0.1 * RATE)
  const total = beats.reduce((sum, { units }) => sum + Math.round(units * unit * RATE), 0)
  const samples = new Float32Array(total + lead * 2)
  // sound that starts at full strength clicks
  const ramp = Math.min(Math.round(0.005 * RATE), Math.floor((unit * RATE) / 3))
  let at = lead
  for (const { on, units } of beats) {
    const size = Math.round(units * unit * RATE)
    if (on) {
      for (let i = 0; i < size; i++) {
        const edge = Math.min(1, i / ramp, (size - 1 - i) / ramp)
        samples[at + i] = 0.6 * edge * Math.sin((2 * Math.PI * tone * i) / RATE)
      }
    }
    at += size
  }
  return { sampleRate: RATE, channels: [samples] }
}
