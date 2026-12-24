import { describe, expect, it } from 'vitest'
import { goOn, tapSpeed, tempoName, ticksBetween, type BeatSound } from './beat'
import { drawSpectrum, fft, frequencyAt } from './spectrum'
import { playFaster } from './resample'
import { changeTempo, stretchTime } from './tempo'
import {
  keysSeconds,
  keyTones,
  makeTone,
  nearestNote,
  readHertz,
  readKeys,
  TONE_RATE,
} from './tones'
import type { Pcm } from './types'

const sine = (hz: number, seconds: number, sampleRate = 44_100): Pcm => ({
  sampleRate,
  channels: [
    Float32Array.from(
      { length: seconds * sampleRate },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / sampleRate),
    ),
  ],
})

/** The strongest frequency, to a fraction of a hertz. */
function strongest(channel: Float32Array, sampleRate: number, from = 0): number {
  const size = 32_768
  const real = Float32Array.from(
    { length: size },
    (_, i) => (channel[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)),
  )
  const imaginary = new Float32Array(size)
  fft(real, imaginary)
  const power = Array.from({ length: size / 2 }, (_, i) => Math.hypot(real[i], imaginary[i]))
  const at = power.indexOf(Math.max(...power))
  const [a, b, c] = [power[at - 1] ?? 0, power[at], power[at + 1]].map(Math.log)
  return ((at + (a - c) / (2 * (a - 2 * b + c))) * sampleRate) / size
}
const loudness = (channel: Float32Array, from: number, to: number) =>
  Math.sqrt(channel.slice(from, to).reduce((sum, v) => sum + v * v, 0) / (to - from))

describe('speed and pitch apart', () => {
  it.each([0.5, 0.8, 1.25, 2])('keeps the pitch at %s times the speed', async (factor) => {
    const made = await stretchTime(sine(440, 3), factor)
    expect(made.channels[0].length).toBe(Math.round((3 * 44_100) / factor))
    expect(strongest(made.channels[0], 44_100, 8000)).toBeCloseTo(440, 0)
    // waves that cancel each other out would show as holes
    const [n] = [made.channels[0].length]
    for (let at = 4000; at + 4000 < n; at += 2000)
      expect(loudness(made.channels[0], at, at + 1500)).toBeGreaterThan(0.33)
  })
  it.each([-12, -5, 3, 12])('keeps the length at %s semitones', async (semitones) => {
    const made = await changeTempo(sine(440, 2.5), 1, semitones)
    expect(Math.abs(made.channels[0].length - 2.5 * 44_100)).toBeLessThan(3)
    const wanted = 440 * 2 ** (semitones / 12)
    expect(Math.abs(strongest(made.channels[0], 44_100, 8000) / wanted - 1)).toBeLessThan(0.002)
  })
  it.each([3000, 6000])('adds no tones of its own to one of %s hertz', async (hz) => {
    for (const made of [
      await changeTempo(sine(hz, 2), 1, 2),
      await playFaster(sine(hz, 2), 1.25),
    ]) {
      const from = 20_000
      const size = 32_768
      const re = Float32Array.from(
        { length: size },
        (_, i) => made.channels[0][from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)),
      )
      const im = new Float32Array(size)
      fft(re, im)
      const power = Array.from({ length: size / 2 }, (_, i) => Math.hypot(re[i], im[i]))
      const top = Math.max(...power)
      const at = power.indexOf(top)
      const other = Math.max(...power.filter((_, i) => Math.abs(i - at) > 60))
      expect(20 * Math.log10(other / top)).toBeLessThan(-45)
    }
  })
  it('leaves out what the faster sound cannot hold', async () => {
    const made = await playFaster(sine(16_000, 1), 2)
    expect(loudness(made.channels[0], 2000, 18_000)).toBeLessThan(0.001)
    expect(loudness((await playFaster(sine(1000, 1), 2)).channels[0], 2000, 18_000)).toBeCloseTo(
      0.354,
      2,
    )
  })
  it('is not put off by ears that move against each other', async () => {
    const [one] = sine(440, 2).channels
    const made = await stretchTime(
      { sampleRate: 44_100, channels: [one, one.map((v) => -v)] },
      1.25,
    )
    expect(strongest(made.channels[0], 44_100, 8000)).toBeCloseTo(440, 0)
  })
  it.each([0.5, 0.75, 1.5, 2])('keeps every click once at %s times the speed', async (factor) => {
    const rate = 44_100
    const channel = new Float32Array(rate * 10)
    const clicks = Array.from({ length: 19 }, (_, i) =>
      Math.round((0.4 + i * 0.5 + (i % 3) * 0.013) * rate),
    )
    for (const at of clicks)
      for (let k = 0; k < 200; k++) channel[at + k] = Math.exp(-k / 40) * Math.sin(k * 0.9)
    const [made] = (await stretchTime({ sampleRate: rate, channels: [channel] }, factor)).channels
    const heard: number[] = []
    for (let i = 0; i < made.length; i++)
      if (Math.abs(made[i]) > 0.25 && i - (heard.at(-1) ?? -1e9) > 600) heard.push(i)
    expect(heard).toHaveLength(clicks.length)
    heard.forEach((at, i) => expect(Math.abs(at - clicks[i] / factor)).toBeLessThan(rate * 0.004))
  })
  it('takes very short sounds, and keeps both ears together', async () => {
    expect((await stretchTime(sine(440, 0.05), 2)).channels[0].length).toBeGreaterThan(0)
    const two = { ...sine(300, 1), channels: [sine(300, 1).channels[0], sine(300, 1).channels[0]] }
    const made = await stretchTime(two, 1.3)
    expect(made.channels[0]).toEqual(made.channels[1])
  })
})

describe('spectrum', () => {
  it('agrees with the sum it stands for', () => {
    const values = Float32Array.from({ length: 16 }, (_, i) => Math.sin(i * 1.3) + i / 9)
    const [re, im] = [values.slice(), new Float32Array(16)]
    fft(re, im)
    for (let k = 0; k < 16; k++) {
      let [a, b] = [0, 0]
      values.forEach((v, i) => {
        a += v * Math.cos((2 * Math.PI * k * i) / 16)
        b -= v * Math.sin((2 * Math.PI * k * i) / 16)
      })
      expect(re[k]).toBeCloseTo(a, 3)
      expect(im[k]).toBeCloseTo(b, 3)
    }
  })
  it.each([true, false])('shows a tone at its height, octaves even: %s', async (log) => {
    const image = { width: 40, height: 200, log, top: 8000, range: 60, colours: 'grey' as const }
    const { data } = await drawSpectrum(sine(1000, 1), image)
    const column = Array.from({ length: 200 }, (_, y) => data[(y * 40 + 20) * 4])
    const row = column.indexOf(Math.max(...column))
    expect(frequencyAt((199 - row + 0.5) / 200, 8000, log) / 1000).toBeCloseTo(1, 1)
    expect(column.filter((v) => v > 128).length).toBeLessThan(20)
  })
  it('shows a tone that moves against itself in the two ears', async () => {
    const [one] = sine(1000, 1).channels
    const both = { sampleRate: 44_100, channels: [one, one.map((v) => -v)] }
    const { data } = await drawSpectrum(both, {
      width: 20,
      height: 200,
      log: false,
      top: 8000,
      range: 60,
      colours: 'grey',
    })
    const column = Array.from({ length: 200 }, (_, y) => data[(y * 20 + 10) * 4])
    expect(frequencyAt((199 - column.indexOf(255) + 0.5) / 200, 8000, false) / 1000).toBeCloseTo(
      1,
      1,
    )
  })
  it('draws silence without dividing by nothing', async () => {
    const quiet = { sampleRate: 8000, channels: [new Float32Array(100)] }
    const { data } = await drawSpectrum(quiet, {
      width: 5,
      height: 5,
      log: true,
      top: 0,
      range: 60,
      colours: 'fire',
    })
    expect([...data.slice(0, 4)]).toEqual([4, 6, 14, 255])
  })
})

describe('tones', () => {
  it.each(['sine', 'triangle', 'square', 'saw'] as const)(
    '%s has the right pitch and loudness',
    (shape) => {
      const { channels } = makeTone({ kind: 'tone', shape, left: 440, right: 880 }, 1, -6)
      expect(channels).toHaveLength(2)
      expect(strongest(channels[0], TONE_RATE)).toBeCloseTo(440, 0)
      expect(strongest(channels[1], TONE_RATE)).toBeCloseTo(880, 0)
      const peak = Math.max(...channels[0].slice(5000, 9000).map(Math.abs))
      expect(peak).toBeGreaterThan(0.48)
      expect(peak).toBeLessThanOrEqual(0.502)
      expect(channels[0][0]).toBeCloseTo(0)
    },
  )
  it('sweeps from one end to the other', () => {
    const [all] = makeTone(
      { kind: 'sweep', shape: 'sine', from: 200, to: 3200, even: true },
      10,
      0,
    ).channels
    // half way through it is half way in octaves
    expect(
      strongest(all.slice(5 * TONE_RATE - 1024, 5 * TONE_RATE + 1024), TONE_RATE) / 800,
    ).toBeCloseTo(1, 1)
  })
  it('makes noise that gets weaker as it should', () => {
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const fall = (noise: 'white' | 'pink' | 'brown') => {
      const [all] = makeTone({ kind: 'noise', noise }, 6, 0, random).channels
      const band = (low: number) => {
        let sum = 0
        for (let at = 0; at + 8192 < all.length; at += 8192) {
          const [re, im] = [all.slice(at, at + 8192), new Float32Array(8192)]
          fft(re, im)
          const [a, b] = [low, low * 2].map((hz) => Math.round((hz / TONE_RATE) * 8192))
          for (let i = a; i < b; i++) sum += (re[i] ** 2 + im[i] ** 2) / (b - a)
        }
        return 10 * Math.log10(sum)
      }
      return (band(4000) - band(500)) / 3
    }
    expect(fall('white')).toBeCloseTo(0, 0)
    expect(Math.abs(fall('pink') + 3)).toBeLessThan(0.7)
    expect(Math.abs(fall('brown') + 6)).toBeLessThan(0.8)
  })
  it('dials', () => {
    expect(keyTones('5')).toEqual([770, 1336])
    expect(keyTones('x')).toBeUndefined()
    expect(readKeys('+91 98-a#,')).toEqual(['9', '1', '9', '8', 'A', '#', ','])
    const settings = { kind: 'keys' as const, keys: '12', each: 0.1, gap: 0.05 }
    expect(keysSeconds(settings)).toBeCloseTo(0.25)
    expect(makeTone(settings, 99, 0).channels[0]).toHaveLength(0.25 * TONE_RATE)
  })
  it('takes fractions of a hertz', () => {
    expect(readHertz('261.63')).toBe(261.63)
    expect(readHertz(' 261,63 ')).toBe(261.63)
    for (const bad of ['', '0.5', '20001', 'a', '1e9']) expect(readHertz(bad), bad).toBeUndefined()
  })
  it('names notes', () => {
    expect(nearestNote(440)).toBe('A4')
    expect(nearestNote(261.63)).toBe('C4')
    expect(nearestNote(445)).toBe('A4 +20 cents')
  })
})

describe('beats', () => {
  it('reads taps, with a slip among them', () => {
    expect(tapSpeed([0, 500, 1000, 1500])).toBe(120)
    expect(tapSpeed([0, 500, 1000, 1700, 2000, 2500])).toBe(120)
    expect(tapSpeed([0, 9000, 9600])).toBe(100)
    expect(tapSpeed([5])).toBeUndefined()
    expect(tempoName(120)).toBe('Allegro')
  })
  it('loses no beat while the speed is changed all the time', () => {
    let last: { at: number; beat: number } | undefined
    const heard: number[] = []
    const order: number[] = []
    let plan = { bpm: 100, beats: ['strong', 'plain', 'plain'] as BeatSound[], parts: 1 }
    let { began, from } = goOn(undefined, plan, 0)
    let given = from
    for (let now = 0; now < 20; now += 0.05) {
      // a new speed twenty times a second
      plan = { ...plan, bpm: 100 + Math.round(20 * Math.sin(now)) }
      ;({ began, from } = goOn(last, plan, now))
      given = from
      for (const { at, beat } of ticksBetween(plan, given, now + 0.05 - began)) {
        last = { at: began + at, beat }
        heard.push(last.at)
        order.push(beat)
      }
    }
    heard.slice(1).forEach((at, i) => expect(at - heard[i]).toBeLessThan(0.8))
    order.slice(1).forEach((beat, i) => expect(beat).toBe((order[i] + 1) % 3))
    expect(heard.length).toBeGreaterThan(29)
  })
  it('keeps the clicks between beats when the speed changes', () => {
    const plan = { bpm: 60, beats: ['strong', 'plain'] as BeatSound[], parts: 4 }
    for (const beat of [0, 1]) {
      const last = { at: 10, beat }
      const { began, from } = goOn(last, plan, 10.3)
      const ticks = ticksBetween(plan, from, from + 1.2).map(({ at, sound }) => [
        Number((began + at).toFixed(3)),
        sound,
      ])
      const next = beat ? 'strong' : 'plain'
      expect(ticks.slice(0, 4)).toEqual([
        [10.5, 'between'],
        [10.75, 'between'],
        [11, next],
        [11.25, 'between'],
      ])
    }
  })
  it('gives each click once, however the time is cut', () => {
    const plan = { bpm: 133, beats: ['strong', 'plain', 'off'] as const, parts: 2 }
    const own = { ...plan, beats: [...plan.beats] }
    const whole = ticksBetween(own, 0, 20)
    const parts: typeof whole = []
    for (let at = 0; at < 20; at += 0.137)
      parts.push(...ticksBetween(own, at, Math.min(20, at + 0.137)))
    expect(parts).toEqual(whole)
    expect(whole.slice(0, 7).map(({ sound }) => sound)).toEqual([
      'strong',
      'between',
      'plain',
      'between',
      'off',
      'between',
      'strong',
    ])
  })
})
