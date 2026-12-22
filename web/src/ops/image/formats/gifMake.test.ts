import { describe, expect, it } from 'vitest'
import { decodeGif } from './gifDecode'
import {
  delayToFps,
  encodeGif,
  estimateGifBytes,
  fitBox,
  fpsToDelay,
  gifSize,
  repeatFor,
  storableDelay,
} from './gifMake'
import { createRaster, type Rgba } from '../engine/pixels'

describe('gif maker arithmetic', () => {
  it('rounds delays to hundredths and keeps them playable', () => {
    expect(storableDelay(100)).toBe(100)
    expect(storableDelay(84)).toBe(80)
    expect(storableDelay(85)).toBe(90)
    expect(storableDelay(5)).toBe(20)
    expect(storableDelay(Number.NaN)).toBe(100)
    expect(storableDelay(1e9)).toBe(655_350)
  })

  it('turns frame rates into delays and back', () => {
    expect(fpsToDelay(10)).toBe(100)
    expect(fpsToDelay(12)).toBe(80)
    expect(fpsToDelay(25)).toBe(40)
    expect(fpsToDelay(100)).toBe(20)
    expect(fpsToDelay(0.5)).toBe(2000)
    expect(delayToFps(100)).toBe(10)
    expect(delayToFps(40)).toBe(25)
    expect(delayToFps(80)).toBe(12.5)
  })

  it('encodes the loop count the way GIF counts it', () => {
    expect(repeatFor('forever')).toBe(0)
    expect(repeatFor(1)).toBe(-1)
    expect(repeatFor(2)).toBe(1)
    expect(repeatFor(5)).toBe(4)
    expect(repeatFor(0)).toBe(-1)
    expect(repeatFor(1e6)).toBe(65535)
  })

  it('sizes the animation from the first picture', () => {
    expect(gifSize({ width: 1600, height: 900 }, 480)).toEqual({ width: 480, height: 270 })
    expect(gifSize({ width: 300, height: 400 }, 150)).toEqual({ width: 150, height: 200 })
    expect(gifSize({ width: 0, height: 0 }, 100)).toEqual({ width: 100, height: 100 })
  })

  it('fits later pictures inside the first one, centred', () => {
    const frame = { width: 400, height: 300 }
    // same shape fills it
    expect(fitBox({ width: 800, height: 600 }, frame)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    })
    // a tall picture is letterboxed left and right
    expect(fitBox({ width: 300, height: 600 }, frame)).toEqual({
      x: 125,
      y: 0,
      width: 150,
      height: 300,
    })
    // a wide one top and bottom, and small ones are scaled up to fit
    expect(fitBox({ width: 100, height: 25 }, frame)).toEqual({
      x: 0,
      y: 100,
      width: 400,
      height: 100,
    })
  })

  it('estimates size in proportion to pixels and frames', () => {
    const one = estimateGifBytes({ width: 100, height: 100 }, 1)
    const ten = estimateGifBytes({ width: 100, height: 100 }, 10)
    const twenty = estimateGifBytes({ width: 100, height: 100 }, 20)
    expect(ten).toBeGreaterThan(one * 5)
    // each extra frame adds the same amount
    expect(twenty - ten).toBe(ten - estimateGifBytes({ width: 100, height: 100 }, 0))
  })
})

describe('gif maker encoding', () => {
  const solid = (colour: Rgba) => createRaster(8, 6, colour)

  it('writes frames that decode back with the same count, delays and colours', async () => {
    const colours: Rgba[] = [
      [255, 0, 0, 255],
      [0, 128, 255, 255],
      [20, 200, 60, 255],
    ]
    const bytes = await encodeGif(colours.map(solid), {
      delay: [120, 40, 333],
      repeat: repeatFor(3),
    })
    const gif = decodeGif(bytes)
    expect(gif.frameCount).toBe(3)
    expect(gif.width).toBe(8)
    expect(gif.height).toBe(6)
    expect(gif.delays).toEqual([120, 40, 330])
    expect(gif.loops).toBe(2)
    gif.frames.forEach((f, i) => {
      expect(Array.from(f.image.data.subarray(0, 4))).toEqual(colours[i])
      expect(Array.from(f.image.data.subarray(-4))).toEqual(colours[i])
    })
  })

  it('leaves the loop block out for a single play', async () => {
    const bytes = await encodeGif([solid([0, 0, 0, 255]), solid([255, 255, 255, 255])], {
      delay: 100,
      repeat: repeatFor(1),
    })
    const gif = decodeGif(bytes)
    expect(gif.loops).toBeUndefined()
    expect(gif.delays).toEqual([100, 100])
  })

  it('refuses frames of different sizes and an empty list', async () => {
    await expect(encodeGif([], { delay: 100, repeat: 0 })).rejects.toThrow(/at least one/)
    await expect(
      encodeGif([solid([0, 0, 0, 255]), createRaster(4, 4, [0, 0, 0, 255])], {
        delay: 100,
        repeat: 0,
      }),
    ).rejects.toThrow(/same size/)
  })
})
