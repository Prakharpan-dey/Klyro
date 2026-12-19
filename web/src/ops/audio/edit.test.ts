import { describe, expect, it } from 'vitest'
import {
  changeRate,
  concat,
  cut,
  cutRanges,
  dbToGain,
  detectSilence,
  fade,
  gain,
  gainToDb,
  normalize,
  peakOf,
  peaks,
  remix,
  removeSilence,
  resample,
  reverse,
  slice,
} from './edit'
import { durationOf, frameCount, type Pcm } from './types'

const rate = 1000

function tone(seconds: number, amp = 0.5, channels = 1, sampleRate = rate): Pcm {
  const n = Math.round(seconds * sampleRate)
  return {
    sampleRate,
    channels: Array.from({ length: channels }, () =>
      Float32Array.from(
        { length: n },
        (_, i) => amp * Math.sin((2 * Math.PI * 50 * i) / sampleRate),
      ),
    ),
  }
}

function ramp(n: number): Pcm {
  return { sampleRate: rate, channels: [Float32Array.from({ length: n }, (_, i) => i / n)] }
}

function silence(seconds: number): Pcm {
  return { sampleRate: rate, channels: [new Float32Array(Math.round(seconds * rate))] }
}

describe('decibels', () => {
  it('converts both ways', () => {
    expect(dbToGain(0)).toBe(1)
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3)
    expect(gainToDb(dbToGain(-12.5))).toBeCloseTo(-12.5, 6)
    expect(gainToDb(0)).toBe(-Infinity)
  })
})

describe('gain', () => {
  it('changes the peak by the asked amount', () => {
    const src = tone(1, 0.25)
    const { pcm, clipped } = gain(src, 6)
    expect(peakOf(pcm) / peakOf(src)).toBeCloseTo(dbToGain(6), 4)
    expect(clipped).toBe(0)
  })

  it('holds overs at full scale and counts them', () => {
    const { pcm, clipped } = gain(
      { sampleRate: rate, channels: [Float32Array.of(0.9, -0.9, 0.1)] },
      6,
    )
    expect(Array.from(pcm.channels[0]).map((v) => Number(v.toFixed(3)))).toEqual([1, -1, 0.2])
    expect(clipped).toBe(2)
  })

  it('leaves the input alone', () => {
    const src = tone(0.1)
    const before = src.channels[0].slice()
    gain(src, -10)
    expect(src.channels[0]).toEqual(before)
  })
})

describe('normalize', () => {
  it('puts the loudest sample on the target', () => {
    const { pcm, appliedDb } = normalize(tone(1, 0.1), -1)
    expect(gainToDb(peakOf(pcm))).toBeCloseTo(-1, 2)
    expect(appliedDb).toBeCloseTo(-1 - gainToDb(0.1), 1)
  })

  it('leaves silence silent', () => {
    const { pcm, appliedDb } = normalize(silence(0.1), 0)
    expect(peakOf(pcm)).toBe(0)
    expect(appliedDb).toBe(0)
  })
})

describe('fade', () => {
  it('starts and ends silent and leaves the middle alone', () => {
    const src: Pcm = { sampleRate: rate, channels: [new Float32Array(1000).fill(1)] }
    const out = fade(src, 0.1, 0.2).channels[0]
    expect(out[0]).toBe(0)
    expect(out[999]).toBe(0)
    expect(out[50]).toBeCloseTo(0.25, 2) // half way in, squared
    expect(out[500]).toBe(1)
    expect(out[99]).toBeLessThan(1)
    expect(out[100]).toBe(1)
    expect(out[799]).toBe(1)
    expect(out[800]).toBeLessThan(1)
  })

  it('shares out fades that are longer than the file', () => {
    const src: Pcm = { sampleRate: rate, channels: [new Float32Array(100).fill(1)] }
    const out = fade(src, 1, 1).channels[0]
    expect(out[0]).toBe(0)
    expect(out[99]).toBe(0)
    expect(out.length).toBe(100)
  })
})

describe('reverse', () => {
  it('puts the last sample first', () => {
    const src = ramp(10)
    const out = reverse(src).channels[0]
    expect(out[0]).toBe(src.channels[0][9])
    expect(out[9]).toBe(src.channels[0][0])
    expect(src.channels[0][0]).toBe(0)
  })
})

describe('slice and cut', () => {
  it('keeps a range', () => {
    const out = slice(ramp(1000), 0.2, 0.5)
    expect(frameCount(out)).toBe(300)
    expect(out.channels[0][0]).toBeCloseTo(0.2)
  })

  it('clamps a range that runs off the end', () => {
    expect(frameCount(slice(ramp(1000), 0.9, 5))).toBe(100)
    expect(frameCount(slice(ramp(1000), 0.5, 0.2))).toBe(0)
  })

  it('removes a range', () => {
    const out = cut(ramp(1000), 0.2, 0.5)
    expect(frameCount(out)).toBe(700)
    expect(out.channels[0][199]).toBeCloseTo(0.199)
    expect(out.channels[0][200]).toBeCloseTo(0.5)
  })

  it('removes overlapping ranges once', () => {
    const out = cutRanges(ramp(1000), [
      { start: 0.5, end: 0.7 },
      { start: 0.1, end: 0.2 },
      { start: 0.6, end: 0.8 },
    ])
    expect(frameCount(out)).toBe(1000 - 100 - 300)
  })
})

describe('resampling', () => {
  it('keeps the duration when the rate changes', () => {
    const src = tone(2, 0.5, 2, 44100)
    const out = resample(src, 48000)
    expect(out.sampleRate).toBe(48000)
    expect(durationOf(out)).toBeCloseTo(2, 3)
    expect(out.channels).toHaveLength(2)
  })

  it('speeds up by shortening, which raises the pitch', () => {
    const src = tone(2)
    const fast = changeRate(src, 2)
    expect(durationOf(fast)).toBeCloseTo(1, 3)
    expect(fast.sampleRate).toBe(rate)
    const slow = changeRate(src, 0.5)
    expect(durationOf(slow)).toBeCloseTo(4, 3)
  })

  it('refuses a speed of zero', () => {
    expect(() => changeRate(tone(1), 0)).toThrow()
  })

  it('folds and copies channels', () => {
    const stereo: Pcm = {
      sampleRate: rate,
      channels: [Float32Array.of(1, 1), Float32Array.of(0, -1)],
    }
    expect(Array.from(remix(stereo, 1).channels[0])).toEqual([0.5, 0])
    const mono = remix({ sampleRate: rate, channels: [Float32Array.of(0.3)] }, 2)
    expect(mono.channels).toHaveLength(2)
    expect(mono.channels[1][0]).toBeCloseTo(0.3)
  })
})

describe('concat', () => {
  it('joins end to end at the highest rate and channel count', () => {
    const out = concat([tone(1, 0.5, 1, 1000), tone(1, 0.5, 2, 2000)])
    expect(out.sampleRate).toBe(2000)
    expect(out.channels).toHaveLength(2)
    expect(durationOf(out)).toBeCloseTo(2, 3)
  })

  it('overlaps each join by the crossfade', () => {
    const a: Pcm = { sampleRate: rate, channels: [new Float32Array(1000).fill(1)] }
    const b: Pcm = { sampleRate: rate, channels: [new Float32Array(1000).fill(-1)] }
    const out = concat([a, b, a], 0.25)
    expect(frameCount(out)).toBe(3000 - 500)
    expect(out.channels[0][0]).toBe(1)
    expect(out.channels[0][1000]).toBe(-1)
    // the middle of the first join is an even mix
    expect(Math.abs(out.channels[0][875])).toBeLessThan(0.05)
  })

  it('never lets a crossfade swallow a short clip', () => {
    const out = concat([tone(1), tone(0.2), tone(1)], 5)
    expect(durationOf(out)).toBeCloseTo(2.2 - 0.1 - 0.1, 2)
  })
})

describe('silence', () => {
  const take = concat([tone(1), silence(2), tone(1), silence(0.3), tone(1)])

  it('finds gaps longer than the minimum', () => {
    const found = detectSilence(take, { thresholdDb: -40, minSeconds: 0.5 })
    expect(found).toHaveLength(1)
    expect(found[0].start).toBeGreaterThan(0.95)
    expect(found[0].start).toBeLessThanOrEqual(1.01)
    expect(found[0].end).toBeCloseTo(3, 1)
  })

  it('removes them, keeping padding either side', () => {
    const found = detectSilence(take, { thresholdDb: -40, minSeconds: 0.5 })
    const { pcm, removedSeconds, ranges } = removeSilence(take, found, 0.1)
    expect(ranges).toHaveLength(1)
    expect(removedSeconds).toBeGreaterThan(1.75)
    expect(removedSeconds).toBeLessThan(1.85)
    expect(durationOf(pcm)).toBeCloseTo(durationOf(take) - removedSeconds, 3)
  })

  it('finds nothing in a steady tone', () => {
    expect(detectSilence(tone(2, 0.5), { thresholdDb: -40, minSeconds: 0.2 })).toEqual([])
  })

  it('treats a silent file as one long gap', () => {
    expect(detectSilence(silence(1), { thresholdDb: -40, minSeconds: 0.2 })).toEqual([
      { start: 0, end: 1 },
    ])
  })
})

describe('peaks', () => {
  it('gives one low and one high per bucket', () => {
    const p = peaks(tone(1, 0.5), 10)
    expect(p.min).toHaveLength(10)
    expect(p.max[0]).toBeCloseTo(0.5, 1)
    expect(p.min[0]).toBeCloseTo(-0.5, 1)
  })

  it('copes with more buckets than samples and with nothing at all', () => {
    expect(peaks(ramp(3), 10).max).toHaveLength(10)
    expect(peaks(silence(0), 4).max).toEqual(new Float32Array(4))
  })
})
