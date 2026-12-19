import { frameCount, type Pcm } from './types'

/**
 * Edits on decoded sound. Every function returns new arrays and leaves its
 * input alone: the decoded file is cached for the preview, and a second run
 * with other settings has to start from the same original.
 */

export function dbToGain(db: number): number {
  return 10 ** (db / 20)
}

export function gainToDb(gain: number): number {
  return gain > 0 ? 20 * Math.log10(gain) : -Infinity
}

function map(pcm: Pcm, fn: (channel: Float32Array) => Float32Array): Pcm {
  return { sampleRate: pcm.sampleRate, channels: pcm.channels.map(fn) }
}

function secondsToFrame(pcm: Pcm, seconds: number): number {
  return Math.min(frameCount(pcm), Math.max(0, Math.round(seconds * pcm.sampleRate)))
}

/** Loudest absolute sample across every channel, 0 to 1 (or more, before clamping). */
export function peakOf(pcm: Pcm): number {
  let peak = 0
  for (const channel of pcm.channels) {
    for (let i = 0; i < channel.length; i++) {
      const v = Math.abs(channel[i])
      if (v > peak) peak = v
    }
  }
  return peak
}

export interface GainResult {
  pcm: Pcm
  /** samples that would have gone past full scale and were held at it */
  clipped: number
}

/** Louder or quieter by `db`. Anything pushed past full scale is held there and counted. */
export function gain(pcm: Pcm, db: number): GainResult {
  const g = dbToGain(db)
  let clipped = 0
  const out = map(pcm, (channel) => {
    const next = new Float32Array(channel.length)
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i] * g
      if (v > 1) {
        next[i] = 1
        clipped++
      } else if (v < -1) {
        next[i] = -1
        clipped++
      } else next[i] = v
    }
    return next
  })
  return { pcm: out, clipped }
}

/** Scales so the loudest sample lands on `peakDb` (0 is full scale). Silence stays silent. */
export function normalize(pcm: Pcm, peakDb: number): { pcm: Pcm; appliedDb: number } {
  const peak = peakOf(pcm)
  if (peak === 0) return { pcm: map(pcm, (c) => c.slice()), appliedDb: 0 }
  const appliedDb = peakDb - gainToDb(peak)
  return { pcm: gain(pcm, appliedDb).pcm, appliedDb }
}

/**
 * Fades in from silence and out to silence. The curve is squared rather than
 * straight: the ear hears level on a log scale, and a straight ramp sounds as
 * if it jumps up at the start and drops off a cliff at the end.
 */
export function fade(pcm: Pcm, inSeconds: number, outSeconds: number): Pcm {
  const n = frameCount(pcm)
  // two fades longer than the file meet in the middle instead of overlapping
  let fadeIn = Math.round(Math.max(0, inSeconds) * pcm.sampleRate)
  let fadeOut = Math.round(Math.max(0, outSeconds) * pcm.sampleRate)
  if (fadeIn + fadeOut > n) {
    const scale = n / (fadeIn + fadeOut)
    fadeIn = Math.floor(fadeIn * scale)
    fadeOut = n - fadeIn
  }
  return map(pcm, (channel) => {
    const next = channel.slice()
    for (let i = 0; i < fadeIn; i++) {
      const t = i / fadeIn
      next[i] *= t * t
    }
    for (let i = 0; i < fadeOut; i++) {
      // the last sample is silent, so the file ends without a click
      const t = i / fadeOut
      next[n - 1 - i] *= t * t
    }
    return next
  })
}

export function reverse(pcm: Pcm): Pcm {
  return map(pcm, (channel) => channel.slice().reverse())
}

/** The part from `start` to `end`, in seconds. */
export function slice(pcm: Pcm, start: number, end: number): Pcm {
  const a = secondsToFrame(pcm, start)
  const b = Math.max(a, secondsToFrame(pcm, end))
  return map(pcm, (channel) => channel.slice(a, b))
}

/** Everything except the part from `start` to `end`. */
export function cut(pcm: Pcm, start: number, end: number): Pcm {
  return cutRanges(pcm, [{ start, end }])
}

export interface Range {
  start: number
  end: number
}

/** Removes several ranges in one pass; they may arrive in any order and may overlap. */
export function cutRanges(pcm: Pcm, ranges: Range[]): Pcm {
  const n = frameCount(pcm)
  const frames = ranges
    .map((r) => [secondsToFrame(pcm, r.start), secondsToFrame(pcm, r.end)] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])
  // merge overlaps so nothing is skipped twice
  const merged: [number, number][] = []
  for (const [a, b] of frames) {
    const last = merged[merged.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else merged.push([a, b])
  }
  const removed = merged.reduce((sum, [a, b]) => sum + (b - a), 0)
  return map(pcm, (channel) => {
    const next = new Float32Array(n - removed)
    let at = 0
    let from = 0
    for (const [a, b] of merged) {
      next.set(channel.subarray(from, a), at)
      at += a - from
      from = b
    }
    next.set(channel.subarray(from), at)
    return next
  })
}

/**
 * Resamples one channel by `step` input frames per output frame. Going down,
 * each output sample averages the span it covers, which keeps the worst of the
 * aliasing out; going up, it interpolates between neighbours.
 */
function stretch(channel: Float32Array, step: number, length: number): Float32Array {
  const out = new Float32Array(length)
  const last = channel.length - 1
  if (last < 0) return out
  if (step <= 1) {
    for (let i = 0; i < length; i++) {
      const pos = i * step
      const j = Math.min(last, Math.floor(pos))
      const k = Math.min(last, j + 1)
      const t = pos - j
      out[i] = channel[j] * (1 - t) + channel[k] * t
    }
    return out
  }
  for (let i = 0; i < length; i++) {
    const a = Math.min(last, Math.floor(i * step))
    const b = Math.min(channel.length, Math.max(a + 1, Math.floor((i + 1) * step)))
    let sum = 0
    for (let j = a; j < b; j++) sum += channel[j]
    out[i] = sum / (b - a)
  }
  return out
}

/** Same sound at another sample rate. */
export function resample(pcm: Pcm, sampleRate: number): Pcm {
  if (sampleRate === pcm.sampleRate) return pcm
  const step = pcm.sampleRate / sampleRate
  const length = Math.round(frameCount(pcm) / step)
  return { sampleRate, channels: pcm.channels.map((c) => stretch(c, step, length)) }
}

/**
 * Plays `factor` times as fast, by resampling. Like a tape run faster, the
 * pitch moves with the speed: 2× is an octave up, 0.5× an octave down.
 */
export function changeRate(pcm: Pcm, factor: number): Pcm {
  if (!(factor > 0)) throw new RangeError('Speed must be above zero')
  if (factor === 1) return map(pcm, (c) => c.slice())
  const length = Math.max(1, Math.round(frameCount(pcm) / factor))
  return map(pcm, (c) => stretch(c, factor, length))
}

/** Mono becomes copies; more channels than wanted are folded down by averaging. */
export function remix(pcm: Pcm, count: number): Pcm {
  const have = pcm.channels.length
  if (have === count) return pcm
  if (count > have) {
    return {
      sampleRate: pcm.sampleRate,
      channels: Array.from({ length: count }, (_, i) => pcm.channels[i % have].slice()),
    }
  }
  const n = frameCount(pcm)
  const channels = Array.from({ length: count }, (_, target) => {
    const sources = pcm.channels.filter((_, i) => i % count === target)
    const next = new Float32Array(n)
    for (const source of sources) for (let i = 0; i < n; i++) next[i] += source[i]
    for (let i = 0; i < n; i++) next[i] /= sources.length
    return next
  })
  return { sampleRate: pcm.sampleRate, channels }
}

/**
 * Joins clips end to end. They are brought to the highest sample rate and
 * channel count among them first, so nothing is thrown away. A crossfade
 * overlaps each join, which shortens the total by that much per join.
 */
export function concat(clips: Pcm[], crossfadeSeconds = 0): Pcm {
  if (!clips.length) return { sampleRate: 44100, channels: [new Float32Array(0)] }
  const sampleRate = Math.max(...clips.map((c) => c.sampleRate))
  const count = Math.max(...clips.map((c) => c.channels.length))
  const ready = clips.map((c) => remix(resample(c, sampleRate), count))

  // a crossfade can be at most half of the shorter neighbour, or it would eat a clip
  const want = Math.max(0, Math.round(crossfadeSeconds * sampleRate))
  const overlaps = ready
    .slice(1)
    .map((clip, i) =>
      Math.min(want, Math.floor(frameCount(clip) / 2), Math.floor(frameCount(ready[i]) / 2)),
    )
  const total = ready.reduce((n, c) => n + frameCount(c), 0) - overlaps.reduce((n, o) => n + o, 0)

  const channels = Array.from({ length: count }, () => new Float32Array(total))
  let at = 0
  ready.forEach((clip, index) => {
    const overlap = index ? overlaps[index - 1] : 0
    const start = at - overlap
    for (let c = 0; c < count; c++) {
      const source = clip.channels[c]
      const target = channels[c]
      for (let i = 0; i < overlap; i++) {
        // equal power, so the join does not dip in loudness
        const t = (i + 0.5) / overlap
        const into = Math.sin((t * Math.PI) / 2)
        const away = Math.cos((t * Math.PI) / 2)
        target[start + i] = target[start + i] * away + source[i] * into
      }
      target.set(source.subarray(overlap), start + overlap)
    }
    at = start + frameCount(clip)
  })
  return { sampleRate, channels }
}

export interface SilenceOptions {
  /** anything quieter than this counts as silence, in dBFS, e.g. -45 */
  thresholdDb: number
  /** gaps shorter than this are pauses, not silence */
  minSeconds: number
}

/** Windows this long are judged as one; 10 ms is shorter than any word. */
const WINDOW_SECONDS = 0.01

/** Stretches of silence at least `minSeconds` long, in seconds, in order. */
export function detectSilence(pcm: Pcm, { thresholdDb, minSeconds }: SilenceOptions): Range[] {
  const n = frameCount(pcm)
  const limit = dbToGain(thresholdDb)
  const window = Math.max(1, Math.round(WINDOW_SECONDS * pcm.sampleRate))
  const ranges: Range[] = []
  let runStart = -1

  const close = (endFrame: number) => {
    if (runStart >= 0 && (endFrame - runStart) / pcm.sampleRate >= minSeconds) {
      ranges.push({ start: runStart / pcm.sampleRate, end: endFrame / pcm.sampleRate })
    }
    runStart = -1
  }

  for (let from = 0; from < n; from += window) {
    const to = Math.min(n, from + window)
    let loud = false
    for (const channel of pcm.channels) {
      for (let i = from; i < to; i++) {
        if (Math.abs(channel[i]) > limit) {
          loud = true
          break
        }
      }
      if (loud) break
    }
    if (loud) close(from)
    else if (runStart < 0) runStart = from
  }
  close(n)
  return ranges
}

/**
 * Removes the given silences, leaving `padSeconds` of each on either side so
 * words do not run into each other.
 */
export function removeSilence(
  pcm: Pcm,
  silences: Range[],
  padSeconds: number,
): { pcm: Pcm; removedSeconds: number; ranges: Range[] } {
  const pad = Math.max(0, padSeconds)
  const ranges = silences
    .map((r) => ({ start: r.start + pad, end: r.end - pad }))
    .filter((r) => r.end > r.start)
  const out = cutRanges(pcm, ranges)
  const removedSeconds = (frameCount(pcm) - frameCount(out)) / pcm.sampleRate
  return { pcm: out, removedSeconds, ranges }
}

export interface Peaks {
  min: Float32Array
  max: Float32Array
}

/** `count` buckets of the lowest and highest sample across channels, for drawing. */
export function peaks(pcm: Pcm, count: number): Peaks {
  const buckets = Math.max(1, Math.floor(count))
  const min = new Float32Array(buckets)
  const max = new Float32Array(buckets)
  const n = frameCount(pcm)
  if (!n) return { min, max }
  const per = n / buckets
  for (let b = 0; b < buckets; b++) {
    const from = Math.min(n - 1, Math.floor(b * per))
    const to = Math.max(from + 1, Math.min(n, Math.floor((b + 1) * per)))
    // very long files are read sparsely: a bucket of a million frames still
    // draws as one line, and the outline barely changes
    const stride = Math.max(1, Math.floor((to - from) / 2048))
    let lo = 0
    let hi = 0
    for (const channel of pcm.channels) {
      for (let i = from; i < to; i += stride) {
        const v = channel[i]
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    min[b] = lo
    max[b] = hi
  }
  return { min, max }
}
