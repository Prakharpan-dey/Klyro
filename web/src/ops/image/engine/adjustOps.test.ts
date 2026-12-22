import { describe, expect, it } from 'vitest'
import {
  adjustmentSteps,
  blurSteps,
  boxFromPoints,
  centreRect,
  filterSteps,
  formatPx,
  fractionToPx,
  fractionToSlider,
  isNeutral,
  NEUTRAL,
  pixelateSteps,
  PRESETS,
  redactSteps,
  sharpenSteps,
  shrinkRaster,
  sliderToFraction,
} from './adjustOps'
import { createRaster } from './pixels'
import { applySteps } from './steps'

describe('adjust sliders', () => {
  it('sends nothing while every slider sits at zero', () => {
    expect(isNeutral(NEUTRAL)).toBe(true)
    expect(adjustmentSteps(NEUTRAL)).toEqual([])
  })

  it('sends only the sliders that moved', () => {
    const values = { ...NEUTRAL, contrast: 20, hue: -90 }
    expect(isNeutral(values)).toBe(false)
    expect(adjustmentSteps(values)).toEqual([{ op: 'adjust', params: { contrast: 20, hue: -90 } }])
  })
})

describe('filter presets', () => {
  it('names all eight looks once each', () => {
    expect(PRESETS.map((p) => p.id)).toEqual([
      'grayscale',
      'sepia',
      'invert',
      'vintage',
      'cool',
      'warm',
      'contrast',
      'duotone',
    ])
  })

  it('turns percent strength into a fraction, and zero into no step', () => {
    expect(filterSteps({ filter: 'sepia', strength: 40 })).toEqual([
      { op: 'filter', params: { filter: 'sepia', strength: 0.4 } },
    ])
    expect(filterSteps({ filter: 'sepia', strength: 0 })).toEqual([])
  })

  it('carries the two colours only for duotone', () => {
    const steps = filterSteps({
      filter: 'duotone',
      strength: 100,
      dark: '#000000',
      light: '#ffffff',
    })
    expect(steps[0].params).toEqual({
      filter: 'duotone',
      strength: 1,
      dark: '#000000',
      light: '#ffffff',
    })
    const plain = filterSteps({ filter: 'invert', strength: 100, dark: '#000000' })
    expect(plain[0].params).toEqual({ filter: 'invert', strength: 1 })
  })
})

describe('length sliders', () => {
  it('runs from nothing to the maximum, slowly at first', () => {
    expect(sliderToFraction(0, 0.05)).toBe(0)
    expect(sliderToFraction(100, 0.05)).toBeCloseTo(0.05)
    expect(sliderToFraction(50, 0.05)).toBeCloseTo(0.0125)
    expect(sliderToFraction(150, 0.05)).toBeCloseTo(0.05)
  })

  it('finds its way back from a fraction to the slider', () => {
    for (const v of [0, 12, 50, 99, 100])
      expect(fractionToSlider(sliderToFraction(v, 0.1), 0.1)).toBeCloseTo(v)
  })

  it('reads a fraction as pixels of the longer side', () => {
    expect(fractionToPx(0.01, 4000, 3000)).toBe(40)
    expect(fractionToPx(0.01, 3000, 4000)).toBe(40)
    expect(formatPx(40.4)).toBe('40 px')
    expect(formatPx(2.46)).toBe('2.5 px')
  })

  it('makes no step for a zero length', () => {
    expect(blurSteps(0)).toEqual([])
    expect(pixelateSteps(0)).toEqual([])
    expect(blurSteps(0.01)).toEqual([{ op: 'blur', params: { radius: 0.01 } }])
    expect(pixelateSteps(0.02)).toEqual([{ op: 'pixelate', params: { block: 0.02 } }])
  })

  it('turns sharpen percent into the amount the filter wants', () => {
    expect(sharpenSteps({ amount: 0, radius: 0.001, threshold: 0 })).toEqual([])
    expect(sharpenSteps({ amount: 150, radius: 0.001, threshold: 3.6 })).toEqual([
      { op: 'sharpen', params: { amount: 1.5, radius: 0.001, threshold: 4 } },
    ])
  })

  it('takes the middle of a picture for the 1:1 view', () => {
    expect(centreRect(4000, 3000, 400)).toEqual({ x: 1800, y: 1300, width: 400, height: 400 })
    expect(centreRect(300, 200, 400)).toEqual({ x: 0, y: 0, width: 300, height: 200 })
  })
})

describe('redaction boxes', () => {
  it('orders the corners and keeps the box inside the picture', () => {
    expect(boxFromPoints({ x: 0.8, y: 0.9 }, { x: 0.2, y: -0.3 })).toEqual({
      x: 0.2,
      y: 0,
      width: 0.6000000000000001,
      height: 0.9,
    })
    expect(boxFromPoints({ x: 0.5, y: 0.5 }, { x: 1.4, y: 0.7 })?.width).toBe(0.5)
  })

  it('ignores a click that did not drag', () => {
    expect(boxFromPoints({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.6 })).toBeNull()
  })

  it('fills solid boxes in the chosen colour', () => {
    const rect = { x: 0, y: 0, width: 0.5, height: 0.5 }
    expect(redactSteps([rect], 'fill', '#ff0000')).toEqual([
      { op: 'fill', params: { rect, colour: '#ff0000' } },
    ])
  })

  it('paints over exactly the box, leaving the rest alone', () => {
    const img = createRaster(10, 10, [255, 255, 255, 255])
    const out = applySteps(img, redactSteps([{ x: 0, y: 0, width: 0.5, height: 0.5 }], 'fill'))
    expect([...out.data.subarray(0, 4)]).toEqual([0, 0, 0, 255])
    const outside = (9 * 10 + 9) * 4
    expect([...out.data.subarray(outside, outside + 4)]).toEqual([255, 255, 255, 255])
  })

  it('runs pixelate and blur only inside each box', () => {
    for (const mode of ['pixelate', 'blur'] as const) {
      const [step] = redactSteps([{ x: 0.1, y: 0.1, width: 0.2, height: 0.2 }], mode)
      expect(step.op).toBe('region')
      const img = createRaster(200, 200, [255, 255, 255, 255])
      const inside = (30 * 200 + 30) * 4
      const outside = (150 * 200 + 150) * 4
      img.data.set([0, 0, 0, 255], inside)
      img.data.set([0, 0, 0, 255], outside)
      const out = applySteps(img, [step])
      // the dark pixel inside the box is smeared, the one outside is untouched
      expect(out.data[inside]).toBeGreaterThan(0)
      expect(out.data[outside]).toBe(0)
    }
  })
})

describe('swatch shrinking', () => {
  it('averages down to the asked size and leaves small pictures alone', () => {
    const img = createRaster(4, 2, [0, 0, 0, 255])
    img.data.set([255, 255, 255, 255], 0)
    img.data.set([255, 255, 255, 255], 4)
    img.data.set([255, 255, 255, 255], 16)
    img.data.set([255, 255, 255, 255], 20)
    const small = shrinkRaster(img, 2)
    expect([small.width, small.height]).toEqual([2, 1])
    expect([...small.data]).toEqual([255, 255, 255, 255, 0, 0, 0, 255])
    expect(shrinkRaster(img, 10)).toBe(img)
  })
})
