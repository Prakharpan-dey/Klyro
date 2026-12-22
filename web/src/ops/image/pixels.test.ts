import { describe, expect, it } from 'vitest'
import {
  adjust,
  applyFilter,
  boxesForGauss,
  colorKey,
  cornerColour,
  createRaster,
  cropRaster,
  diff,
  fillRect,
  gaussianBlur,
  innerCropFor,
  medianCut,
  parseHex,
  pixelate,
  rotateArbitrary,
  SizeMismatchError,
  toHex,
  unsharp,
  type Raster,
  type Rgba,
} from './pixels'
import { applySteps } from './steps'

function solid(w: number, h: number, c: Rgba): Raster {
  return createRaster(w, h, c)
}

function at(img: Raster, x: number, y: number): number[] {
  const i = (y * img.width + x) * 4
  return Array.from(img.data.subarray(i, i + 4))
}

/** Left half black, right half white. */
function halves(w: number, h: number): Raster {
  const img = createRaster(w, h, [0, 0, 0, 255])
  for (let y = 0; y < h; y++)
    for (let x = w / 2; x < w; x++) img.data.set([255, 255, 255, 255], (y * w + x) * 4)
  return img
}

describe('colours', () => {
  it('reads and writes hex', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255, 255])
    expect(parseHex('10203080')).toEqual([16, 32, 48, 128])
    expect(parseHex('nope')).toEqual([0, 0, 0, 255])
    expect(toHex([16, 32, 48])).toBe('#102030')
  })
})

describe('adjust', () => {
  it('leaves the picture alone at zero', () => {
    const img = solid(2, 2, [12, 130, 250, 200])
    expect(Array.from(adjust(img, {}).data)).toEqual(Array.from(img.data))
    expect(Array.from(adjust(img, { brightness: 0, contrast: 0, hue: 0 }).data)).toEqual(
      Array.from(img.data),
    )
  })

  it('brightens, darkens and keeps alpha', () => {
    expect(at(adjust(solid(1, 1, [100, 100, 100, 77]), { brightness: 50 }), 0, 0)).toEqual([
      164, 164, 164, 77,
    ])
    expect(at(adjust(solid(1, 1, [100, 100, 100, 255]), { exposure: -50 }), 0, 0)).toEqual([
      50, 50, 50, 255,
    ])
  })

  it('removes all colour at saturation −100', () => {
    const [r, g, b] = at(adjust(solid(1, 1, [200, 40, 90, 255]), { saturation: -100 }), 0, 0)
    expect(r).toBe(g)
    expect(g).toBe(b)
  })

  it('warms by raising red and lowering blue', () => {
    const [r, , b] = at(adjust(solid(1, 1, [128, 128, 128, 255]), { warmth: 50 }), 0, 0)
    expect(r).toBeGreaterThan(128)
    expect(b).toBeLessThan(128)
  })

  it('turns red toward green with a 120° hue shift', () => {
    const [r, g] = at(adjust(solid(1, 1, [255, 0, 0, 255]), { hue: 120 }), 0, 0)
    expect(g).toBeGreaterThan(r)
  })
})

describe('filters', () => {
  it('grayscale, invert and sepia', () => {
    const px = solid(1, 1, [255, 0, 0, 255])
    const [r, g, b] = at(applyFilter(px, { filter: 'grayscale' }), 0, 0)
    expect([r, g, b]).toEqual([54, 54, 54])
    expect(at(applyFilter(px, { filter: 'invert' }), 0, 0)).toEqual([0, 255, 255, 255])
    expect(at(applyFilter(solid(1, 1, [100, 100, 100, 255]), { filter: 'sepia' }), 0, 0)).toEqual([
      135, 120, 94, 255,
    ])
  })

  it('strength 0 is the original and 0.5 is half way', () => {
    const px = solid(1, 1, [200, 0, 0, 255])
    expect(at(applyFilter(px, { filter: 'invert', strength: 0 }), 0, 0)).toEqual([200, 0, 0, 255])
    expect(at(applyFilter(px, { filter: 'invert', strength: 0.5 }), 0, 0)).toEqual([
      128, 128, 128, 255,
    ])
  })

  it('duotone maps black and white to the two colours', () => {
    const img = halves(2, 1)
    const out = applyFilter(img, { filter: 'duotone', dark: '#102030', light: '#f0e0d0' })
    expect(at(out, 0, 0)).toEqual([16, 32, 48, 255])
    expect(at(out, 1, 0)).toEqual([240, 224, 208, 255])
  })

  it('every named filter runs', () => {
    for (const filter of ['vintage', 'cool', 'warm', 'contrast'] as const) {
      expect(applyFilter(halves(4, 4), { filter }).data.length).toBe(64)
    }
  })
})

describe('blur and sharpen', () => {
  it('box sizes are odd and grow with sigma', () => {
    const small = boxesForGauss(1)
    const big = boxesForGauss(10)
    for (const s of [...small, ...big]) expect(s % 2).toBe(1)
    expect(big[0]).toBeGreaterThan(small[0])
  })

  it('leaves a flat colour flat and softens an edge', () => {
    expect(at(gaussianBlur(solid(9, 9, [40, 80, 120, 255]), 3), 4, 4)).toEqual([40, 80, 120, 255])
    const out = gaussianBlur(halves(20, 4), 2)
    const [left] = at(out, 9, 2)
    const [right] = at(out, 10, 2)
    expect(left).toBeGreaterThan(0)
    expect(right).toBeLessThan(255)
    expect(at(out, 0, 0)[0]).toBe(0)
  })

  it('does not darken colour next to transparent pixels', () => {
    const img = createRaster(10, 1)
    for (let x = 0; x < 5; x++) img.data.set([255, 0, 0, 255], x * 4)
    const [r, g, b, a] = at(gaussianBlur(img, 2), 4, 0)
    expect([r, g, b]).toEqual([255, 0, 0])
    expect(a).toBeLessThan(255)
  })

  it('unsharp pushes the two sides of an edge apart', () => {
    const img = createRaster(20, 1, [100, 100, 100, 255])
    for (let x = 10; x < 20; x++) img.data.set([160, 160, 160, 255], x * 4)
    const out = unsharp(img, { amount: 1, radius: 2 })
    expect(at(out, 9, 0)[0]).toBeLessThan(100)
    expect(at(out, 10, 0)[0]).toBeGreaterThan(160)
    expect(at(out, 0, 0)[0]).toBe(100)
  })
})

describe('regions', () => {
  it('pixelates into flat blocks', () => {
    const out = pixelate(halves(4, 2), 4)
    for (let x = 0; x < 4; x++) expect(at(out, x, 0)).toEqual([128, 128, 128, 255])
  })

  it('fills a rectangle, clipped to the picture', () => {
    const out = fillRect(
      solid(4, 4, [0, 0, 0, 255]),
      { x: 2, y: 2, width: 10, height: 10 },
      [9, 9, 9, 255],
    )
    expect(at(out, 3, 3)).toEqual([9, 9, 9, 255])
    expect(at(out, 1, 1)).toEqual([0, 0, 0, 255])
  })

  it('crops', () => {
    const out = cropRaster(halves(4, 2), { x: 1, y: 0, width: 2, height: 1 })
    expect([out.width, out.height]).toEqual([2, 1])
    expect(at(out, 0, 0)[0]).toBe(0)
    expect(at(out, 1, 0)[0]).toBe(255)
  })

  it('a region step only touches its rectangle', () => {
    const img = solid(10, 10, [50, 50, 50, 255])
    const out = applySteps(img, [
      {
        op: 'region',
        params: {
          rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
          steps: [
            { op: 'fill', params: { rect: { x: 0, y: 0, width: 1, height: 1 }, colour: '#000' } },
          ],
        },
      },
    ])
    expect(at(out, 2, 2)).toEqual([0, 0, 0, 255])
    expect(at(out, 7, 7)).toEqual([50, 50, 50, 255])
  })
})

describe('colour key', () => {
  it('clears the key colour and fades near it', () => {
    const img = createRaster(3, 1)
    img.data.set([255, 255, 255, 255, 240, 240, 240, 255, 0, 0, 0, 255])
    const out = colorKey(img, { colour: '#ffffff', tolerance: 1, softness: 10 })
    expect(at(out, 0, 0)[3]).toBe(0)
    expect(at(out, 1, 0)[3]).toBeGreaterThan(0)
    expect(at(out, 1, 0)[3]).toBeLessThan(255)
    expect(at(out, 2, 0)[3]).toBe(255)
  })

  it('guesses the background from the corners', () => {
    const img = solid(5, 5, [255, 255, 255, 255])
    img.data.set([0, 0, 0, 255], 0)
    expect(cornerColour(img)).toBe('#ffffff')
  })
})

describe('palette', () => {
  it('finds the two colours of a two-colour picture, biggest first', () => {
    const img = createRaster(10, 1)
    for (let x = 0; x < 10; x++) img.data.set(x < 7 ? [255, 0, 0, 255] : [0, 0, 255, 255], x * 4)
    const swatches = medianCut(img, 2)
    expect(swatches.map((s) => s.hex)).toEqual(['#ff0000', '#0000ff'])
    expect(swatches[0].share).toBeCloseTo(0.7)
  })

  it('skips transparent pixels and stops when colours run out', () => {
    expect(medianCut(createRaster(4, 4), 5)).toEqual([])
    expect(medianCut(solid(4, 4, [1, 2, 3, 255]), 5)).toHaveLength(1)
  })
})

describe('diff', () => {
  it('reports 0% for identical pictures', () => {
    const r = diff(halves(4, 4), halves(4, 4))
    expect(r.changed).toBe(0)
    expect(r.ratio).toBe(0)
  })

  it('counts and highlights changed pixels', () => {
    const b = halves(4, 4)
    b.data.set([1, 2, 3, 255], 0)
    const r = diff(halves(4, 4), b, 0, '#00ff00')
    expect(r.changed).toBe(1)
    expect(r.ratio).toBe(1 / 16)
    expect(at(r.image, 0, 0)).toEqual([0, 255, 0, 255])
    expect(diff(halves(4, 4), b, 5).changed).toBe(0)
  })

  it('refuses pictures of different sizes', () => {
    expect(() => diff(halves(4, 4), halves(2, 2))).toThrow(SizeMismatchError)
  })
})

describe('rotate', () => {
  it('inner crop is the whole picture at 0° and shrinks as the angle grows', () => {
    expect(innerCropFor(400, 300, 0)).toEqual({ width: 400, height: 300 })
    const five = innerCropFor(400, 300, 5)
    const ten = innerCropFor(400, 300, -10)
    expect(five.width).toBeLessThan(400)
    expect(ten.width).toBeLessThan(five.width)
    // a square at 45° keeps the inscribed square, side / √2
    expect(innerCropFor(100, 100, 45).width).toBe(70)
  })

  it('0° is a copy, and 90° on a bigger canvas swaps the sides', () => {
    const img = halves(4, 2)
    expect(Array.from(rotateArbitrary(img, { degrees: 0 }).data)).toEqual(Array.from(img.data))
    const turned = rotateArbitrary(img, { degrees: 90 })
    expect([turned.width, turned.height]).toEqual([2, 4])
    // clockwise: the black left half ends up on top
    expect(at(turned, 0, 0)[0]).toBe(0)
    expect(at(turned, 0, 3)[0]).toBe(255)
  })

  it('fills uncovered corners with the background, or leaves them clear', () => {
    const img = solid(20, 20, [255, 0, 0, 255])
    expect(at(rotateArbitrary(img, { degrees: 30 }), 0, 0)[3]).toBe(0)
    expect(at(rotateArbitrary(img, { degrees: 30, background: '#0000ff' }), 0, 0)).toEqual([
      0, 0, 255, 255,
    ])
    const cropped = rotateArbitrary(img, { degrees: 30, crop: true })
    expect(at(cropped, 0, 0)).toEqual([255, 0, 0, 255])
  })
})

describe('steps', () => {
  it('uses lengths as fractions of the longer side, the same at any size', () => {
    const small = applySteps(halves(20, 4), [{ op: 'pixelate', params: { block: 0.5 } }])
    // 0.5 of 20 px = 10 px blocks, so the left half becomes one flat block
    expect(at(small, 0, 0)).toEqual(at(small, 9, 3))
  })

  it('throws on an unknown step', () => {
    expect(() => applySteps(halves(2, 2), [{ op: 'nope' }])).toThrow('Unknown image step')
  })
})
