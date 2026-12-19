import { describe, expect, it } from 'vitest'
import {
  barRects,
  fitPeaks,
  bucketsFor,
  outlinePoints,
  safeColor,
  waveformSvg,
  type WaveformImage,
} from './waveform'

const peaks = { min: Float32Array.of(-0.5, 0, -1), max: Float32Array.of(0.5, 0, 0.25) }
const image: WaveformImage = {
  width: 100,
  height: 40,
  style: 'bars',
  color: '#ff0000',
  background: null,
  bar: 10,
  gap: 5,
}

describe('waveform geometry', () => {
  it('fits as many bars as the width allows', () => {
    expect(bucketsFor(image)).toBe(7)
    expect(bucketsFor({ ...image, style: 'line' })).toBe(100)
  })

  it('centres each bar and keeps silence visible', () => {
    const rects = barRects(peaks, image)
    expect(rects).toHaveLength(3)
    expect(rects[0]).toEqual({ x: 30, y: 10, w: 10, h: 20 })
    expect(rects[1].h).toBe(1)
    expect(rects[2]).toMatchObject({ y: 0, h: 40 })
    expect(rects[2].x - rects[1].x).toBe(15)
  })

  it('walks the highs then the lows for the outline', () => {
    const points = outlinePoints(peaks, { ...image, style: 'line' })
    expect(points).toHaveLength(6)
    expect(points[0]).toEqual([0, 10])
    expect(points[2]).toEqual([100, 15])
    expect(points[3]).toEqual([100, 40])
    expect(points[5]).toEqual([0, 30])
  })
})

describe('waveformSvg', () => {
  it('writes bars with the chosen colours', () => {
    const svg = waveformSvg(peaks, { ...image, background: '#000000' })
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"')).toBe(
      true,
    )
    expect(svg).toContain('<rect width="100" height="40" fill="#000000"/>')
    expect(svg).toContain('fill="#ff0000"')
    expect(svg.match(/<rect x=/g)).toHaveLength(3)
  })

  it('writes the outline as one path', () => {
    const svg = waveformSvg(peaks, { ...image, style: 'line' })
    expect(svg.match(/<path d="M0 10L/)).toBeTruthy()
    expect(svg).not.toContain('<rect')
  })

  it('never lets a colour become markup', () => {
    expect(safeColor('"/><script>', '#123456')).toBe('#123456')
    const svg = waveformSvg(peaks, { ...image, color: 'red"><script>' })
    expect(svg).not.toContain('script')
  })
})

describe('fitPeaks', () => {
  it('scales the loudest peak to full height', () => {
    const fitted = fitPeaks({ min: Float32Array.of(-0.1, -0.05), max: Float32Array.of(0.05, 0.2) })
    expect(fitted.max[1]).toBeCloseTo(1)
    expect(fitted.min[0]).toBeCloseTo(-0.5)
  })

  it('leaves silence alone', () => {
    const silent = { min: new Float32Array(3), max: new Float32Array(3) }
    expect(fitPeaks(silent)).toBe(silent)
  })
})
