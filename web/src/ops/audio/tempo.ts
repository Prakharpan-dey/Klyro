import { findOnsets, type Onset } from './onsets'
import { playFaster } from './resample'
import { frameCount, type Pcm } from './types'

/**
 * Speed without pitch, and pitch without speed.
 *
 * The sound is cut into short overlapping pieces that are laid closer together
 * or further apart. Each piece may move a little to where its waves fit those
 * already there, as joined at random they would cancel each other out. This is
 * the method known as WSOLA. It changes nothing about the pieces themselves,
 * so voices stay voices; at the ends of the range music can sound rough.
 */

interface Options {
  signal?: AbortSignal
  onFraction?: (fraction: number) => void
}

const pause = () => new Promise<void>((done) => setTimeout(done, 0))

/** The channel with the most in it. */
function loudest({ channels }: Pcm): Float32Array {
  const [first] = channels
  const step = Math.max(1, Math.floor(first.length / 50_000))
  const energy = channels.map((channel) => {
    let sum = 0
    for (let i = 0; i < channel.length; i += step) sum += channel[i] * channel[i]
    return sum
  })
  return channels[energy.indexOf(Math.max(...energy))]
}

/**
 * Thinned out, which is enough to see where waves fit. One channel speaks for
 * all: added up, two that move against each other would leave nothing.
 */
function thinned(channel: Float32Array, by: number): Float32Array {
  const n = Math.floor(channel.length / by)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let k = 0; k < by; k++) sum += channel[i * by + k]
    out[i] = sum
  }
  return out
}

interface Anchor {
  at: number
  out: number
  sharp: boolean
}

/**
 * Which place of the old sound goes to which of the new. Sharp sounds that come
 * too close to each other for that give way to the sharper one.
 */
function anchors(
  onsets: Onset[],
  factor: number,
  size: number,
  total: number,
  length: number,
): Anchor[] {
  const apart = size * 1.15
  const kept: Onset[] = []
  for (const onset of [...onsets].sort((a, b) => b.jump - a.jump)) {
    const out = onset.at / factor
    if (onset.at < size || out < size || total - onset.at < size || length - out < size) continue
    const near = kept.some((other) => {
      const far = Math.abs(other.at - onset.at)
      return far < apart || far / factor < apart
    })
    if (!near) kept.push(onset)
    if (kept.length > 20_000) break
  }
  return [
    { at: 0, out: 0, sharp: false },
    ...kept
      .sort((a, b) => a.at - b.at)
      .map(({ at }) => ({ at, out: Math.round(at / factor), sharp: true })),
    { at: total, out: length, sharp: false },
    { at: total, out: Infinity, sharp: false },
  ]
}

/** Plays `factor` times as fast at the same pitch. */
export async function stretchTime(pcm: Pcm, factor: number, options: Options = {}): Promise<Pcm> {
  if (!(factor > 0)) throw new RangeError('Speed must be above zero')
  const total = frameCount(pcm)
  const { sampleRate } = pcm
  const size = Math.round(sampleRate * 0.05) & ~1
  if (factor === 1 || total < size * 2) return playFaster(pcm, factor, options)
  const hop = size / 2
  const reach = Math.round(sampleRate * 0.012)
  const by = Math.max(1, Math.round(sampleRate / 11025))
  const lead = loudest(pcm)
  const guide = thinned(lead, by)
  const length = Math.round(total / factor)
  const out = pcm.channels.map(() => new Float32Array(length))
  // the rising half of a Hann window; with the falling one it adds up to one
  const rise = Float32Array.from(
    { length: hop },
    (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / hop),
  )

  /** How well the sound at `at` goes on from where the last piece would have gone on by itself. */
  const fit = (at: number, wanted: number, source: Float32Array, count: number, step: number) => {
    let [both, own] = [0, 1e-9]
    for (let i = 0; i < count; i += step) {
      const a = source[at + i] ?? 0
      both += a * (source[wanted + i] ?? 0)
      own += a * a
    }
    return both / Math.sqrt(own)
  }

  // a sharp sound is laid down once and whole: the pieces that hold it are not moved against each other
  const fixed = anchors(findOnsets(lead, sampleRate), factor, size, total, length)
  let next = 0

  let last = 0
  let since = performance.now()
  for (let to = 0; to < length; to += hop) {
    while (fixed[next + 1].out <= to) next++
    const [one, two] = [fixed[next], fixed[next + 1]]
    // up to where the pieces begin that hold the next one, the way between the two is even
    const open = two.out - size
    const whole = to > open && two.sharp
    const share = Math.min(1, (to - one.out) / Math.max(1, (two.sharp ? open : two.out) - one.out))
    const target = one.at + ((two.sharp ? two.at - size : two.at) - one.at) * share
    let from = Math.round(whole ? two.at - (two.out - to) : target)
    if (whole) from = Math.max(0, from)
    else if (to) {
      const wanted = last + hop
      const middle = Math.min(from, total - size)
      // neither back over the last sharp sound nor on into the next
      const guard = one.sharp ? one.at + Math.round(sampleRate * 0.004) : 0
      const end = two.sharp ? two.at - size : total - size
      const low = Math.max(0, Math.min(guard, end), Math.min(middle - reach, end))
      const high = Math.max(low, Math.min(Math.max(0, end), middle + reach))
      // roughly first, on the thinned sound, and then to the very sample
      let best = -Infinity
      let place = Math.min(high, Math.max(low, middle))
      const count = Math.floor(hop / by)
      for (let at = Math.ceil(low / by); at * by <= high; at++) {
        const how = fit(at, Math.round(wanted / by), guide, count, 1)
        if (how > best) [best, place] = [how, at * by]
      }
      if (by > 1) {
        const near = place
        best = -Infinity
        for (let at = Math.max(low, near - by); at <= Math.min(high, near + by); at++) {
          const how = fit(at, wanted, lead, hop, 3)
          if (how > best) [best, place] = [how, at]
        }
      }
      from = place
    }
    pcm.channels.forEach((channel, c) => {
      const target = out[c]
      for (let i = 0; i < size; i++) {
        const at = to + i
        if (at >= length) break
        const value = channel[from + i] ?? 0
        const weight = i < hop ? (to ? rise[i] : 1) : 1 - rise[i - hop]
        target[at] += value * weight
      }
    })
    last = from
    if (performance.now() - since > 40) {
      options.signal?.throwIfAborted()
      options.onFraction?.(to / length)
      await pause()
      since = performance.now()
    }
  }
  return { sampleRate, channels: out }
}

/** `factor` times as fast and `semitones` higher, each without the other. */
export async function changeTempo(
  pcm: Pcm,
  factor: number,
  semitones: number,
  options: Options = {},
): Promise<Pcm> {
  const ratio = 2 ** (semitones / 12)
  // played faster like a tape it is higher but too short, so it is made longer first
  const stretched = await stretchTime(pcm, factor / ratio, options)
  return playFaster(stretched, ratio, options)
}
