import { describe, expect, it } from 'vitest'
import {
  cropPixels,
  everyTimes,
  frameName,
  frameThinner,
  matchedBitrate,
  MAX_REVERSE_SECONDS,
  MIN_CROP_SIDE,
  parseStamp,
  parseStamps,
  ratioBox,
  reversePlanes,
  reverseRefusal,
  reverseSize,
  reverseWindows,
  speedDuration,
  speedBitrate,
  speedFps,
  speedLabel,
  stretchChunk,
  stretchEnd,
} from './extras'

describe('crop maths', () => {
  const hd = { width: 1920, height: 1080 }

  it('fits the largest centred box of a shape', () => {
    const square = ratioBox(hd, 1)
    expect(square.h).toBe(1)
    expect(square.w).toBeCloseTo(1080 / 1920)
    expect(square.x).toBeCloseTo((1 - 1080 / 1920) / 2)

    const tall = ratioBox(hd, 9 / 16)
    expect(cropPixels(tall, hd)).toEqual({ left: 656, top: 0, width: 608, height: 1080 })

    // a wider shape than the frame trims the top and bottom instead
    const wide = ratioBox({ width: 1080, height: 1920 }, 16 / 9)
    expect(wide.w).toBe(1)
    expect(cropPixels(wide, { width: 1080, height: 1920 }).height).toBe(608)
  })

  it('gives the whole frame for a free shape', () => {
    expect(ratioBox(hd, undefined)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    expect(cropPixels({ x: 0, y: 0, w: 1, h: 1 }, hd)).toEqual({
      left: 0,
      top: 0,
      width: 1920,
      height: 1080,
    })
  })

  it('keeps every side and offset even, and inside the frame', () => {
    const odd = { width: 1281, height: 721 }
    for (const box of [
      { x: 0.1234, y: 0.3333, w: 0.4321, h: 0.2777 },
      { x: 0.999, y: 0.999, w: 0.5, h: 0.5 },
      { x: 0, y: 0, w: 1, h: 1 },
    ]) {
      const rect = cropPixels(box, odd)
      for (const n of [rect.left, rect.top, rect.width, rect.height]) expect(n % 2).toBe(0)
      expect(rect.left + rect.width).toBeLessThanOrEqual(odd.width)
      expect(rect.top + rect.height).toBeLessThanOrEqual(odd.height)
    }
  })

  it('never goes below a size an encoder accepts', () => {
    const rect = cropPixels({ x: 0.5, y: 0.5, w: 0.001, h: 0.001 }, hd)
    expect(rect.width).toBe(MIN_CROP_SIDE)
    expect(rect.height).toBe(MIN_CROP_SIDE)
  })
})

describe('speed maths', () => {
  it('divides the length by the factor', () => {
    expect(speedDuration(60, 2)).toBe(30)
    expect(speedDuration(10, 0.25)).toBe(40)
    expect(speedDuration(9, 1.5)).toBe(6)
  })

  it('labels factors without trailing zeros', () => {
    expect(speedLabel(2)).toBe('2×')
    expect(speedLabel(0.5)).toBe('0.5×')
    expect(speedLabel(1.25)).toBe('1.25×')
  })

  it('thins a sped-up clip to the frame-rate cap', () => {
    const keep = frameThinner(60)
    // 30 fps at 4× is 120 frames a second of output; half survive
    const kept = Array.from({ length: 120 }, (_, i) => i / 120).filter((t) => keep(t))
    expect(kept.length).toBe(60)
  })

  it('keeps every frame when the rate is already under the cap', () => {
    const keep = frameThinner(60)
    const kept = Array.from({ length: 60 }, (_, i) => i / 60).filter((t) => keep(t))
    expect(kept.length).toBe(60)
  })

  it('stretches sound so the chunks join without gaps', () => {
    const factor = 2
    const ramp = Float32Array.from({ length: 1000 }, (_, i) => i)
    let outAt = 0
    let previous: number[] | null = null
    const pieces: number[] = []
    for (let inAt = 0; inAt < 1000; inAt += 300) {
      const chunk = ramp.slice(inAt, Math.min(1000, inAt + 300))
      const end = stretchEnd(inAt + chunk.length, factor)
      const [out] = stretchChunk([chunk], inAt, previous, factor, outAt, end)
      pieces.push(...out)
      previous = [chunk[chunk.length - 1]]
      outAt = end
    }
    expect(pieces.length).toBe(500)
    // twice as fast: output frame j holds input frame 2j
    pieces.forEach((value, j) => expect(value).toBeCloseTo(2 * j))
  })

  it('slows sound down by interpolating between frames', () => {
    const [out] = stretchChunk([Float32Array.from([0, 10, 20, 30])], 0, null, 0.5, 0, 8)
    expect(Array.from(out)).toEqual([0, 5, 10, 15, 20, 25, 30, 30])
  })
})

describe('frame planning', () => {
  it('takes one every interval from the start', () => {
    expect(everyTimes(10, 2, 100)).toEqual({ times: [0, 2, 4, 6, 8], cut: 0 })
    // a moment exactly at the end has no frame to show
    expect(everyTimes(8, 2, 100).times).toEqual([0, 2, 4, 6])
    expect(everyTimes(1, 0.1, 100).times[3]).toBe(0.3)
  })

  it('stops at the cap and says how many were cut', () => {
    expect(everyTimes(100, 1, 30)).toEqual({
      times: Array.from({ length: 30 }, (_, i) => i),
      cut: 70,
    })
  })

  it('plans nothing for a nonsense interval', () => {
    expect(everyTimes(10, 0, 50).times).toEqual([])
    expect(everyTimes(0, 1, 50).times).toEqual([])
  })

  it('reads typed moments in the usual forms', () => {
    expect(parseStamp('12')).toBe(12)
    expect(parseStamp('12.5')).toBe(12.5)
    expect(parseStamp('1:05')).toBe(65)
    expect(parseStamp('1:05.2')).toBeCloseTo(65.2)
    expect(parseStamp('1:02:03')).toBe(3723)
    expect(parseStamp('1:75')).toBeUndefined()
    expect(parseStamp('abc')).toBeUndefined()
    expect(parseStamp('-3')).toBeUndefined()
  })

  it('sorts, dedupes and rejects what is outside the clip', () => {
    const plan = parseStamps('0:05, 2 2.0; 9 0:30 nope', 20, 10)
    expect(plan.times).toEqual([2, 5, 9])
    expect(plan.rejected).toEqual(['0:30', 'nope'])
    expect(parseStamps('1 2 3 4', 20, 2)).toMatchObject({ times: [1, 2], cut: 2 })
  })

  it('names frames so they sort in time order', () => {
    expect(frameName('clip', 5.2, 'png')).toBe('clip-00m05.20s.png')
    expect(frameName('clip', 65, 'jpg')).toBe('clip-01m05.00s.jpg')
    expect(frameName('clip', 59.999, 'png')).toBe('clip-01m00.00s.png')
  })
})

describe('reverse caps', () => {
  it('takes a clip up to the cap and refuses longer ones politely', () => {
    expect(reverseRefusal(MAX_REVERSE_SECONDS)).toBeUndefined()
    expect(reverseRefusal(12)).toBeUndefined()
    const refusal = reverseRefusal(95)
    expect(refusal).toMatch(/1:35/)
    expect(refusal).toMatch(/Trim/)
  })

  it('shrinks big frames to 720p in their own orientation, evenly', () => {
    expect(reverseSize({ width: 1920, height: 1080 })).toEqual({
      width: 1280,
      height: 720,
      scaled: true,
    })
    expect(reverseSize({ width: 1080, height: 1920 })).toEqual({
      width: 720,
      height: 1280,
      scaled: true,
    })
    expect(reverseSize({ width: 640, height: 360 })).toEqual({
      width: 640,
      height: 360,
      scaled: false,
    })
    const odd = reverseSize({ width: 3001, height: 1999 })
    expect(odd.width % 2).toBe(0)
    expect(odd.height % 2).toBe(0)
    expect(odd.height).toBeLessThanOrEqual(720)
  })

  it('cuts the clip into windows from the end, covering all of it', () => {
    const windows = reverseWindows(0, 10, 30, { width: 1280, height: 720 })
    expect(windows[0][1]).toBe(10)
    expect(windows.at(-1)![0]).toBe(0)
    for (let i = 1; i < windows.length; i++) expect(windows[i][1]).toBeCloseTo(windows[i - 1][0])
    // a 720p window holds a few dozen frames, not the whole clip
    const span = windows[0][1] - windows[0][0]
    expect(span * 30 * 1280 * 720).toBeLessThanOrEqual(30_000_000 + 1280 * 720)
  })

  it('turns sound back to front without touching the original', () => {
    const plane = Float32Array.from([1, 2, 3])
    expect(Array.from(reversePlanes([plane])[0])).toEqual([3, 2, 1])
    expect(Array.from(plane)).toEqual([1, 2, 3])
  })
})

describe('bitrate for crop and speed', () => {
  const source = { width: 1280, height: 720, fps: 30, bps: 3_000_000 }

  it('scales with the pixels kept', () => {
    expect(matchedBitrate(source, { width: 640, height: 360, fps: 30 })).toBe(750_000)
  })

  it('scales with the frames a second', () => {
    expect(matchedBitrate(source, { width: 1280, height: 720, fps: speedFps(30, 0.5) })).toBe(
      1_500_000,
    )
  })

  it('never goes above the source', () => {
    expect(matchedBitrate(source, { width: 1280, height: 720, fps: speedFps(30, 4) })).toBe(
      3_000_000,
    )
    expect(speedFps(30, 4)).toBe(60)
  })

  it('keeps a floor, but not one above the source', () => {
    expect(matchedBitrate(source, { width: 16, height: 16, fps: 30 })).toBe(120_000)
    expect(matchedBitrate({ ...source, bps: 80_000 }, { width: 16, height: 16, fps: 30 })).toBe(
      80_000,
    )
  })

  it('leaves the default when the source does not say', () => {
    expect(matchedBitrate({ ...source, bps: 0 }, { width: 640, height: 360, fps: 30 })).toBe(
      undefined,
    )
  })
})

describe('speed bitrate', () => {
  it('asks for less above 30 fps, so a per-frame encoder lands on the target', () => {
    expect(speedBitrate(3_000_000, 60)).toBe(1_500_000)
    expect(speedBitrate(3_000_000, 15)).toBe(3_000_000)
    expect(speedBitrate(undefined, 60)).toBe(undefined)
  })
})
