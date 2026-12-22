import { describe, expect, it } from 'vitest'
import {
  colorNotations,
  formatPalette,
  formatShare,
  inkFor,
  paletteAsCss,
  paletteAsHex,
  paletteAsJson,
  rgbToCmyk,
  rgbToHex,
  rgbToHsl,
} from './colorFormats'

describe('rgbToHex', () => {
  it('pads and lowercases', () => {
    expect(rgbToHex([0, 15, 255])).toBe('#000fff')
    expect(rgbToHex([255, 128, 1])).toBe('#ff8001')
  })

  it('rounds and clamps stray values', () => {
    expect(rgbToHex([300, -4, 127.6])).toBe('#ff0080')
  })
})

describe('rgbToHsl', () => {
  it('converts the primaries and greys', () => {
    expect(rgbToHsl([255, 0, 0])).toEqual([0, 100, 50])
    expect(rgbToHsl([0, 255, 0])).toEqual([120, 100, 50])
    expect(rgbToHsl([0, 0, 255])).toEqual([240, 100, 50])
    expect(rgbToHsl([0, 0, 0])).toEqual([0, 0, 0])
    expect(rgbToHsl([255, 255, 255])).toEqual([0, 0, 100])
    expect(rgbToHsl([128, 128, 128])).toEqual([0, 0, 50])
  })

  it('handles a hue that wraps below zero', () => {
    // magenta-ish red: max is red and blue is above green
    expect(rgbToHsl([255, 0, 128])).toEqual([330, 100, 50])
  })

  it('matches a known mid colour', () => {
    // #3366cc
    expect(rgbToHsl([51, 102, 204])).toEqual([220, 60, 50])
  })
})

describe('rgbToCmyk', () => {
  it('gives pure black as K only', () => {
    expect(rgbToCmyk([0, 0, 0])).toEqual([0, 0, 0, 100])
  })

  it('gives white as nothing', () => {
    expect(rgbToCmyk([255, 255, 255])).toEqual([0, 0, 0, 0])
  })

  it('converts the primaries', () => {
    expect(rgbToCmyk([255, 0, 0])).toEqual([0, 100, 100, 0])
    expect(rgbToCmyk([0, 255, 255])).toEqual([100, 0, 0, 0])
  })

  it('converts a mid colour', () => {
    // #3366cc: k = 0.2, c = (0.8 - 0.2) / 0.8 = 75%
    expect(rgbToCmyk([51, 102, 204])).toEqual([75, 50, 0, 20])
  })
})

describe('colorNotations', () => {
  it('writes every notation', () => {
    expect(colorNotations([51, 102, 204])).toEqual({
      hex: '#3366cc',
      rgb: 'rgb(51, 102, 204)',
      hsl: 'hsl(220, 60%, 50%)',
      cmyk: 'cmyk(75%, 50%, 0%, 20%)',
    })
  })
})

describe('inkFor', () => {
  it('puts dark text on light colours and light text on dark ones', () => {
    expect(inkFor([255, 255, 255])).toBe('#000000')
    expect(inkFor([255, 230, 0])).toBe('#000000')
    expect(inkFor([20, 20, 80])).toBe('#ffffff')
  })
})

describe('palette formats', () => {
  const colors = [
    { hex: '#112233', share: 0.5 },
    { hex: '#aabbcc', share: 0.3333 },
    { hex: '#ffffff', share: 0.1667 },
  ]

  it('lists hex codes one per line', () => {
    expect(paletteAsHex(colors)).toBe('#112233\n#aabbcc\n#ffffff')
  })

  it('writes numbered custom properties inside :root', () => {
    expect(paletteAsCss(colors)).toBe(
      ':root {\n  --color-1: #112233;\n  --color-2: #aabbcc;\n  --color-3: #ffffff;\n}',
    )
  })

  it('writes JSON with shares in percent', () => {
    expect(JSON.parse(paletteAsJson(colors))).toEqual([
      { hex: '#112233', share: 50 },
      { hex: '#aabbcc', share: 33.3 },
      { hex: '#ffffff', share: 16.7 },
    ])
  })

  it('dispatches by format', () => {
    expect(formatPalette(colors, 'hex')).toBe(paletteAsHex(colors))
    expect(formatPalette(colors, 'css')).toBe(paletteAsCss(colors))
    expect(formatPalette(colors, 'json')).toBe(paletteAsJson(colors))
  })

  it('labels shares readably', () => {
    expect(formatShare(0.423)).toBe('42%')
    expect(formatShare(0.0423)).toBe('4.2%')
    expect(formatShare(0.0002)).toBe('<0.1%')
    expect(formatShare(0)).toBe('0.0%')
  })
})
