import { frameCount, type Pcm } from './types'

/**
 * Playing a sound faster or slower, like a tape, without adding tones that were
 * never in it. Each new sample is made of the ones around its place, weighed by
 * a smooth curve that lets no frequency through that the result cannot hold.
 */

interface Options {
  signal?: AbortSignal
  onFraction?: (fraction: number) => void
}

const pause = () => new Promise<void>((done) => setTimeout(done, 0))

/** Waves to each side that are looked at; more of them cut off more sharply. */
const REACH = 16
/** Places between two samples for which the curve is worked out beforehand. */
const FINE = 512

/** Kaiser's window, for about 80 decibels of quiet beside what is wanted. */
function bessel(x: number): number {
  let [sum, term] = [1, 1]
  for (let k = 1; k < 30; k++) {
    term *= (x / (2 * k)) ** 2
    sum += term
  }
  return sum
}
const CURVE = (() => {
  const out = new Float32Array(REACH * FINE + 2)
  for (let i = 0; i <= REACH * FINE; i++) {
    const at = i / FINE
    const wave = at ? Math.sin(Math.PI * at) / (Math.PI * at) : 1
    out[i] = (wave * bessel(8 * Math.sqrt(Math.max(0, 1 - (at / REACH) ** 2)))) / bessel(8)
  }
  return out
})()

/** `factor` times as fast; the pitch goes up with it. */
export async function playFaster(pcm: Pcm, factor: number, options: Options = {}): Promise<Pcm> {
  if (!(factor > 0)) throw new RangeError('Speed must be above zero')
  if (factor === 1) return pcm
  const total = frameCount(pcm)
  const length = Math.max(1, Math.round(total / factor))
  // faster, the highest tones would not fit any more, so they are left out a little below the edge
  const narrow = factor > 1 ? 0.94 / factor : 0.97
  const reach = REACH / narrow
  const out = pcm.channels.map(() => new Float32Array(length))
  let since = performance.now()
  const all = length * pcm.channels.length
  for (const [c, channel] of pcm.channels.entries()) {
    const target = out[c]
    for (let i = 0; i < length; i++) {
      const at = i * factor
      const from = Math.max(0, Math.ceil(at - reach))
      const to = Math.min(total - 1, Math.floor(at + reach))
      let sum = 0
      for (let k = from; k <= to; k++) {
        const place = Math.abs(k - at) * narrow * FINE
        const low = place | 0
        sum += channel[k] * (CURVE[low] + (CURVE[low + 1] - CURVE[low]) * (place - low))
      }
      target[i] = sum * narrow
      if (!(i & 4095) && performance.now() - since > 40) {
        options.signal?.throwIfAborted()
        options.onFraction?.((c * length + i) / all)
        await pause()
        since = performance.now()
      }
    }
  }
  return { sampleRate: pcm.sampleRate, channels: out }
}
