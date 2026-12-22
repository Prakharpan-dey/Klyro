import { describe, expect, it } from 'vitest'
import {
  addBorder,
  borderLayout,
  circleSquare,
  compositeOver,
  cornerCoverage,
  coverBox,
  cutOut,
  shadeBackdrop,
  fitBox,
  memeLayout,
  roundCorners,
  shadowReach,
  wrapLines,
} from './editOps'
import { createRaster, gaussianBlur, type Raster, type Rgba } from './pixels'
import { applySteps } from './steps'

const at = (img: Raster, x: number, y: number) => [
  ...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
]
const red: Rgba = [255, 0, 0, 255]

/** every character is 10 px wide, a space too */
const mono = (s: string) => s.length * 10

describe('border layout', () => {
  it('adds padding and border on every side', () => {
    const l = borderLayout(100, 50, { padding: 10, border: 5 })
    expect(l).toMatchObject({ width: 130, height: 80, inset: 15 })
    expect(l.card).toEqual({ x: 0, y: 0, width: 130, height: 80 })
  })

  it('grows the canvas evenly for a shadow with no offset', () => {
    const l = borderLayout(100, 100, { padding: 0, border: 0, shadow: { blur: 10, x: 0, y: 0 } })
    const reach = shadowReach(10)
    expect(reach).toBe(15)
    expect(l.width).toBe(100 + 2 * reach)
    expect(l.card.x).toBe(reach)
    expect(l.card.y).toBe(reach)
  })

  it('grows more on the side the shadow falls to', () => {
    const l = borderLayout(100, 100, { padding: 0, border: 0, shadow: { blur: 10, x: 6, y: -4 } })
    // left 15-6, right 15+6, top 15+4, bottom 15-4
    expect(l.card).toMatchObject({ x: 9, y: 19 })
    expect(l.width).toBe(100 + 9 + 21)
    expect(l.height).toBe(100 + 19 + 11)
  })

  it('never shrinks a side when the offset is larger than the blur', () => {
    const l = borderLayout(100, 100, { padding: 0, border: 0, shadow: { blur: 2, x: 40, y: 0 } })
    expect(l.card.x).toBe(0)
    expect(l.width).toBe(100 + 3 + 40)
  })
})

describe('border step', () => {
  it('frames the picture with border and padding colours', () => {
    const img = createRaster(10, 10, red)
    // lengths are fractions of the longer side: 0.1 of 10 px is 1 px
    const out = addBorder(img, {
      padding: 0.1,
      border: 0.1,
      borderColour: '#000000',
      paddingColour: '#ffffff',
    })
    expect([out.width, out.height]).toEqual([14, 14])
    expect(at(out, 0, 0)).toEqual([0, 0, 0, 255])
    expect(at(out, 1, 1)).toEqual([255, 255, 255, 255])
    expect(at(out, 2, 2)).toEqual(red)
  })

  it('leaves transparent padding see-through', () => {
    const out = addBorder(createRaster(10, 10, red), {
      padding: 0.2,
      border: 0,
      borderColour: '#000',
    })
    expect(at(out, 0, 0)[3]).toBe(0)
    expect(at(out, 2, 2)).toEqual(red)
  })

  it('casts a soft shadow that fades with distance', () => {
    const out = addBorder(createRaster(20, 20, red), {
      padding: 0,
      border: 0,
      borderColour: '#000',
      shadow: { blur: 0.4, x: 0, y: 0, opacity: 1 },
    })
    const reach = shadowReach(8)
    expect(out.width).toBe(20 + 2 * reach)
    const near = at(out, reach - 1, reach + 10)[3]
    const far = at(out, 0, reach + 10)[3]
    expect(near).toBeGreaterThan(far)
    expect(at(out, reach + 10, reach + 10)).toEqual(red)
  })

  it('runs as a named step', () => {
    const out = applySteps(createRaster(10, 5, red), [
      { op: 'border', params: { padding: 0, border: 0.2, borderColour: '#00ff00' } },
    ])
    expect([out.width, out.height]).toEqual([14, 9])
  })
})

describe('compositeOver', () => {
  it('blends half-transparent pixels over a solid one', () => {
    const dst = createRaster(1, 1, [0, 0, 0, 255])
    compositeOver(dst, createRaster(1, 1, [255, 255, 255, 128]), 0, 0)
    expect(at(dst, 0, 0)[0]).toBeCloseTo(128, -1)
    expect(at(dst, 0, 0)[3]).toBe(255)
  })
})

describe('round corners', () => {
  it('takes the centred square for a circle', () => {
    expect(circleSquare(300, 200)).toEqual({ x: 50, y: 0, size: 200 })
    expect(circleSquare(200, 301)).toEqual({ x: 0, y: 50, size: 200 })
  })

  it('clears the very corner and keeps the middle', () => {
    expect(cornerCoverage(0, 0, 100, 100, 20)).toBe(0)
    expect(cornerCoverage(50, 50, 100, 100, 20)).toBe(1)
    expect(cornerCoverage(50, 0, 100, 100, 20)).toBe(1)
    expect(cornerCoverage(99, 99, 100, 100, 20)).toBe(0)
  })

  it('makes a circle that is square and see-through outside', () => {
    const out = roundCorners(createRaster(40, 20, red), { radius: 0, circle: true })
    expect([out.width, out.height]).toEqual([20, 20])
    expect(at(out, 0, 0)[3]).toBe(0)
    expect(at(out, 10, 10)).toEqual(red)
    expect(at(out, 10, 0)[3]).toBeGreaterThan(0)
  })

  it('leaves the picture alone at radius zero', () => {
    const out = roundCorners(createRaster(10, 10, red), { radius: 0 })
    expect(at(out, 0, 0)).toEqual(red)
  })
})

describe('fit to ratio', () => {
  it('adds bars above and below a wide picture on a square', () => {
    expect(fitBox(400, 200, 1)).toEqual({
      width: 400,
      height: 400,
      x: 0,
      y: 100,
      drawWidth: 400,
      drawHeight: 200,
    })
  })

  it('adds bars at the sides of a tall picture on 16:9', () => {
    const b = fitBox(900, 1600, 16 / 9)
    expect([b.width, b.height]).toEqual([2844, 1600])
    expect(b.drawWidth).toBe(900)
    expect(b.x).toBeCloseTo((2844 - 900) / 2)
  })

  it('needs no bars when the picture already has the ratio', () => {
    expect(fitBox(500, 400, 5 / 4)).toMatchObject({ width: 500, height: 400, x: 0, y: 0 })
  })

  it('scales to a set long side', () => {
    const b = fitBox(4000, 3000, 4 / 5, 1080)
    expect([b.width, b.height]).toEqual([864, 1080])
    expect(b.drawWidth).toBeCloseTo(864)
    expect(b.drawHeight).toBeCloseTo(648)
    expect(b.y).toBeCloseTo((1080 - 648) / 2)
  })

  it('covers the canvas for the blurred backdrop', () => {
    const c = coverBox(400, 200, 100, 100)
    expect(c.height).toBe(100)
    expect(c.width).toBe(200)
    expect(c.x).toBe(-50)
  })
})

describe('text wrapping', () => {
  it('keeps a short line whole', () => {
    expect(wrapLines('one does not', 200, mono)).toEqual(['one does not'])
  })

  it('wraps at word boundaries', () => {
    expect(wrapLines('one does not simply walk', 120, mono)).toEqual([
      'one does not',
      'simply walk',
    ])
  })

  it('breaks a word too long for any line', () => {
    expect(wrapLines('abcdefghij', 40, mono)).toEqual(['abcd', 'efgh', 'ij'])
  })

  it('keeps the line breaks that were typed', () => {
    expect(wrapLines('top\n\nbottom\n', 500, mono)).toEqual(['top', '', 'bottom'])
  })

  it('gives nothing for blank text', () => {
    expect(wrapLines('   ', 100, mono)).toEqual([])
  })
})

describe('meme layout', () => {
  it('puts the top text at the top and the bottom text at the bottom', () => {
    const l = memeLayout(1000, 500, { top: 'top', bottom: 'bottom', size: 0.1 }, mono)
    expect(l.fontSize).toBe(50)
    const [top, bottom] = l.lines
    expect(top.text).toBe('top')
    expect(top.y).toBeLessThan(50)
    expect(bottom.y + l.lineHeight).toBeLessThanOrEqual(500)
    expect(bottom.y).toBeGreaterThan(400)
    expect(top.x).toBe(500)
  })

  it('uppercases when asked', () => {
    const l = memeLayout(1000, 500, { top: 'shout', bottom: '', size: 0.1, uppercase: true }, mono)
    expect(l.lines.map((x) => x.text)).toEqual(['SHOUT'])
  })

  it('wraps long top text inside the width', () => {
    const l = memeLayout(200, 200, { top: 'a b c d e f g h i j', bottom: '', size: 0.1 }, mono)
    for (const line of l.lines) expect(mono(line.text)).toBeLessThanOrEqual(200)
    expect(l.lines.length).toBeGreaterThan(1)
  })

  it('centres an added box on its point', () => {
    const l = memeLayout(
      1000,
      1000,
      { top: '', bottom: '', size: 0.05, boxes: [{ text: 'hi', x: 0.25, y: 0.5 }] },
      mono,
    )
    expect(l.lines).toHaveLength(1)
    expect(l.lines[0].x).toBe(250)
    expect(l.lines[0].y + l.lineHeight / 2).toBeCloseTo(500)
  })
})

describe('shadow under the card', () => {
  it('clears the card rectangle from the mask', () => {
    const mask = new Float32Array(16).fill(1)
    cutOut(mask, 4, { x: 1, y: 1, width: 2, height: 2 })
    expect([...mask]).toEqual([1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1])
  })

  it('leaves clear padding see-through when there is a shadow', () => {
    const out = addBorder(createRaster(20, 20, red), {
      padding: 0.2,
      border: 0,
      borderColour: '#000',
      shadow: { blur: 0.2, x: 0, y: 0.1, opacity: 1 },
    })
    // blur 4 px reaches 6 px; shifted 2 px down, so the card sits at (6, 4), 28 px square
    expect(at(out, 7, 5)[3]).toBe(0)
    expect(at(out, 31, 30)[3]).toBe(0)
    expect(at(out, 12, 10)).toEqual(red)
    // below the card the shadow does show
    expect(at(out, 20, 33)[3]).toBeGreaterThan(0)
  })
})

describe('blurred backdrop', () => {
  it('darkens colour but keeps a see-through picture see-through', () => {
    const img = createRaster(10, 10, [0, 0, 0, 0])
    for (let x = 0; x < 10; x++) img.data.set([200, 100, 50, 255], (5 * 10 + x) * 4)
    const out = shadeBackdrop(gaussianBlur(img, 1))
    expect(at(out, 0, 0)[3]).toBe(0)
    const mid = at(out, 5, 5)
    expect(mid[3]).toBeGreaterThan(0)
    expect(mid[3]).toBeLessThan(255)
    expect(mid[0]).toBeCloseTo(170, -1)
  })
})
