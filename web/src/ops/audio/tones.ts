import type { Pcm } from './types'

export type Shape = 'sine' | 'triangle' | 'square' | 'saw'
export type Noise = 'white' | 'pink' | 'brown'

export type ToneSettings =
  | { kind: 'tone'; shape: Shape; left: number; right: number }
  | { kind: 'sweep'; shape: Shape; from: number; to: number; even: boolean }
  | { kind: 'noise'; noise: Noise }
  | { kind: 'keys'; keys: string; each: number; gap: number }

export const TONE_RATE = 48_000
export const LOWEST_TONE = 1
export const HIGHEST_TONE = 20_000

/** Two tones to a key, as telephones send them. */
const ROWS = [697, 770, 852, 941]
const COLUMNS = [1209, 1336, 1477, 1633]
const PAD = ['123A', '456B', '789C', '*0#D']
export const PHONE_KEYS = PAD.join('')

export function keyTones(key: string): [number, number] | undefined {
  const row = PAD.findIndex((keys) => keys.includes(key))
  return row < 0 ? undefined : [ROWS[row], COLUMNS[PAD[row].indexOf(key)]]
}

/** The keys in what was typed; a comma is a pause. */
export const readKeys = (text: string) =>
  Array.from(text.toUpperCase()).filter((key) => PHONE_KEYS.includes(key) || key === ',')

/**
 * One wave, `phase` from 0 to 1. The jumps of a square or saw are rounded off
 * over one sample either side: left as they are they whistle at high notes.
 */
function wave(shape: Shape, phase: number, step: number): number {
  const soft = (at: number) => {
    if (at < step) {
      const t = at / step
      return t + t - t * t - 1
    }
    if (at > 1 - step) {
      const t = (at - 1) / step
      return t * t + t + t + 1
    }
    return 0
  }
  if (shape === 'sine') return Math.sin(2 * Math.PI * phase)
  if (shape === 'triangle') return 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5)
  if (shape === 'saw') return 2 * phase - 1 - soft(phase)
  return (phase < 0.5 ? 1 : -1) + soft(phase) - soft((phase + 0.5) % 1)
}

function steady(count: number, frequency: (i: number) => number, shape: Shape): Float32Array {
  const out = new Float32Array(count)
  let phase = 0
  for (let i = 0; i < count; i++) {
    const step = frequency(i) / TONE_RATE
    out[i] = wave(shape, phase, step)
    phase = (phase + step) % 1
  }
  return out
}

function hiss(count: number, noise: Noise, random: () => number): Float32Array {
  const out = new Float32Array(count)
  if (noise === 'white') {
    for (let i = 0; i < count; i++) out[i] = random() * 2 - 1
    return out
  }
  if (noise === 'brown') {
    let at = 0
    for (let i = 0; i < count; i++) {
      at = (at + 0.02 * (random() * 2 - 1)) / 1.02
      out[i] = at * 3.5
    }
    return out
  }
  // Paul Kellet's filter: three decibels less with each octave
  const b = [0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < count; i++) {
    const white = random() * 2 - 1
    b[0] = 0.99886 * b[0] + white * 0.0555179
    b[1] = 0.99332 * b[1] + white * 0.0750759
    b[2] = 0.969 * b[2] + white * 0.153852
    b[3] = 0.8665 * b[3] + white * 0.3104856
    b[4] = 0.55 * b[4] + white * 0.5329522
    b[5] = -0.7616 * b[5] - white * 0.016898
    out[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + white * 0.5362) * 0.11
    b[6] = white * 0.115926
  }
  return out
}

/** Edges that begin or end at once make a click. */
function soften(channel: Float32Array, from: number, to: number, over: number) {
  const n = Math.min(over, Math.floor((to - from) / 2))
  for (let i = 0; i < n; i++) {
    const gain = 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
    channel[from + i] *= gain
    channel[to - 1 - i] *= gain
  }
}

export function keysSeconds({
  keys,
  each,
  gap,
}: {
  keys: string
  each: number
  gap: number
}): number {
  const list = readKeys(keys)
  return list.length ? list.length * (each + gap) - gap : 0
}

/** `level` in decibels below the loudest a file can hold. */
export function makeTone(
  settings: ToneSettings,
  seconds: number,
  level: number,
  random: () => number = Math.random,
): Pcm {
  const gain = 10 ** (level / 20)
  const edge = Math.round(TONE_RATE * 0.01)
  let channels: Float32Array[]
  if (settings.kind === 'keys') {
    const list = readKeys(settings.keys)
    const [each, gap] = [settings.each, settings.gap].map((s) => Math.round(s * TONE_RATE))
    const out = new Float32Array(Math.max(1, list.length * (each + gap) - gap))
    list.forEach((key, i) => {
      const tones = keyTones(key)
      if (!tones) return
      const from = i * (each + gap)
      for (let k = 0; k < each; k++) {
        const at = (2 * Math.PI * k) / TONE_RATE
        out[from + k] = (Math.sin(at * tones[0]) + Math.sin(at * tones[1])) / 2
      }
      soften(out, from, from + each, Math.round(TONE_RATE * 0.002))
    })
    channels = [out]
  } else {
    const count = Math.max(1, Math.round(seconds * TONE_RATE))
    if (settings.kind === 'noise') channels = [hiss(count, settings.noise, random)]
    else if (settings.kind === 'sweep') {
      const { from, to, even } = settings
      const at = (i: number) =>
        // the same time for each octave, or the same for each hertz
        even ? from * (to / from) ** (i / count) : from + (to - from) * (i / count)
      channels = [steady(count, at, settings.shape)]
    } else {
      const { left, right, shape } = settings
      channels = [steady(count, () => left, shape)]
      if (right !== left) channels.push(steady(count, () => right, shape))
    }
    for (const channel of channels) soften(channel, 0, count, edge)
  }
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++)
      channel[i] = Math.max(-1, Math.min(1, channel[i])) * gain
  }
  return { sampleRate: TONE_RATE, channels }
}

const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

/** "A4", or "A4 +12 cents" when it is a little off; A4 is 440 Hz. */
export function nearestNote(frequency: number): string {
  const exact = 69 + 12 * Math.log2(frequency / 440)
  const note = Math.round(exact)
  const cents = Math.round((exact - note) * 100)
  const name = `${NOTES[((note % 12) + 12) % 12]}${Math.floor(note / 12) - 1}`
  return cents ? `${name} ${cents > 0 ? '+' : '−'}${Math.abs(cents)} cents` : name
}

/** A frequency as typed, to a hundredth of a hertz; nothing when it is none that can be played. */
export function readHertz(text: string): number | undefined {
  const value = Number(text.trim().replace(',', '.'))
  if (!text.trim() || !(value >= LOWEST_TONE && value <= HIGHEST_TONE)) return undefined
  return Math.round(value * 100) / 100
}
