import { describe, expect, it } from 'vitest'
import { mixups, pictureAs, seenAs } from './blindness'
import { contrast, fixContrast, layOver, ratioText } from './contrast'
import { COLOUR_NAMES } from './names'
import { cssName, harmony, palettePicture, scaleOf, writePalette } from './palette'
import {
  distance,
  hexOf,
  hslText,
  mix,
  nearestName,
  oklchText,
  oklchToRgb,
  readColour,
  rgbToOklch,
  type Rgb,
} from './space'

const hex = (text: string) => {
  const colour = readColour(text)
  return colour && hexOf(colour.rgb, colour.alpha)
}
const rgb = (text: string) => readColour(text)!.rgb

describe('readColour', () => {
  it.each([
    ['#f80', '#ff8800'],
    ['F80', '#ff8800'],
    ['#ff880080', '#ff880080'],
    ['#f808', '#ff880088'],
    ['rgb(255, 136, 0)', '#ff8800'],
    ['rgb(255 136 0 / 50%)', '#ff880080'],
    ['rgba(100%,0%,0%,.5)', '#ff000080'],
    ['255, 136, 0', '#ff8800'],
    ['hsl(32, 100%, 50%)', '#ff8800'],
    ['hsl(0.5turn 100% 25%)', '#008080'],
    ['hsl(-120 100 50)', '#0000ff'],
    ['hwb(120 0% 0%)', '#00ff00'],
    ['hwb(0 50% 50%)', '#808080'],
    ['cmyk(0%, 100%, 100%, 0%)', '#ff0000'],
    ['RebeccaPurple', '#663399'],
    ['transparent', '#00000000'],
    ['lab(54.29% 80.8 69.89)', '#ff0000'],
    ['lch(29.57% 131.2 301.37)', '#0000ff'],
    ['color(srgb 1 0.5 0)', '#ff8000'],
    ['color(display-p3 0.5 0.5 0.5 / 0.5)', '#80808080'],
    ['oklch(62.8% 0.25768 29.23)', '#ff0000'],
    ['oklch(0.628 0.25768 29.23deg)', '#ff0000'],
    ['oklab(100% 0 0)', '#ffffff'],
  ])('%s', (text, wanted) => expect(hex(text)).toBe(wanted))
  it.each(['', 'ff', '#ggg', 'rgb(1,2)', 'hsl(a, 1, 2)', 'url(#a)', '#12345', 'rgb(1 2 3 4 5)'])(
    'refuses %j',
    (text) => expect(readColour(text)).toBeUndefined(),
  )
  it('knows all 148 names', () => expect(COLOUR_NAMES.size).toBe(148))
})

describe('oklch', () => {
  it('goes there and back for every shade', () => {
    for (let i = 0; i < 4096; i++) {
      const own = [(i >> 8) * 17, ((i >> 4) & 15) * 17, (i & 15) * 17] as [number, number, number]
      const { rgb: made, clipped } = oklchToRgb(rgbToOklch(own))
      expect([hexOf(made), clipped]).toEqual([hexOf(own), false])
      expect(hex(oklchText(own))).toBe(hexOf(own))
    }
  })
  it('keeps the hue of what a screen cannot show', () => {
    const { rgb: made, clipped } = oklchToRgb({ l: 0.7, c: 0.4, h: 150 })
    expect(clipped).toBe(true)
    expect(Math.abs(rgbToOklch(made).h - 150)).toBeLessThan(1)
  })
  it('mixes without grey in the middle', () => {
    expect(hexOf(mix(rgb('blue'), rgb('white'), 0))).toBe('#0000ff')
    expect(hexOf(mix(rgb('blue'), rgb('white'), 1))).toBe('#ffffff')
    expect(hexOf(mix([0, 0, 0], [255, 255, 255], 0.5))).toBe('#636363')
  })
  it('writes HSL that reads back', () => {
    for (let i = 0; i < 4096; i += 7) {
      const own = [(i >> 8) * 17, ((i >> 4) & 15) * 17, (i & 15) * 17] as [number, number, number]
      rgb(hslText(own)).forEach((v, k) => expect(Math.abs(v - own[k])).toBeLessThan(0.8))
    }
  })
  it('names what is nearest', () => {
    expect(nearestName(rgb('#ff8c01'))).toEqual({
      name: 'darkorange',
      hex: '#ff8c00',
      exact: false,
    })
    expect(nearestName(rgb('tomato')).exact).toBe(true)
  })
})

describe('palettes', () => {
  it.each(['#3366cc', '#ffffff', '#000000', '#ffff00', '#808080', '#0000ff'])(
    'make a scale of %s that only gets darker',
    (own) => {
      const scale = scaleOf(rgb(own))
      expect(scale.filter((step) => step.own).map((step) => step.hex)).toEqual([own])
      const light = scale.map((step) => rgbToOklch(rgb(step.hex)).l)
      for (let i = 1; i < light.length; i++)
        expect(light[i], `${own} ${i}`).toBeLessThan(light[i - 1])
    },
  )
  it('hold the colour itself in every harmony', () => {
    for (const kind of ['neighbours', 'complement', 'split', 'three', 'four', 'one'] as const) {
      const made = harmony(rgb('#3366cc'), kind)
      expect(made).toContain('#3366cc')
      expect(new Set(made).size).toBe(made.length)
    }
  })
  it('are written for each use', () => {
    const colours = [{ name: 'brand-50', hex: '#ffffff' }]
    expect(writePalette(colours, 'css')).toBe(':root {\n  --brand-50: #ffffff;\n}\n')
    expect(writePalette(colours, 'tailwind')).toBe('@theme {\n  --color-brand-50: #ffffff;\n}\n')
    expect(JSON.parse(writePalette(colours, 'json'))).toEqual({ 'brand-50': '#ffffff' })
    expect(palettePicture(colours)).toContain('fill="#000000">#ffffff<')
    expect([cssName(' My Blue! '), cssName('2 tone'), cssName('---'), cssName('नीला')]).toEqual([
      'my-blue',
      'c2-tone',
      'colour',
      'नीला',
    ])
  })
})

describe('contrast', () => {
  it('gives the published values', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBe(21)
    expect(ratioText(contrast(rgb('#777777'), rgb('white')))).toBe('4.47')
    expect(ratioText(contrast(rgb('#767676'), rgb('white')))).toBe('4.54')
    expect(ratioText(4.4999)).toBe('4.49')
  })
  it('finds a colour that is enough, and no further away than needed', () => {
    for (const [own, against, least] of [
      ['#ff8800', '#ffffff', 4.5],
      ['#3366cc', '#223344', 4.5],
      ['#777777', '#808080', 3],
      ['#888888', '#ffffff', 7],
    ] as const) {
      const made = fixContrast(rgb(own), rgb(against), least)!
      const ratio = contrast(rgb(made), rgb(against))
      expect(ratio).toBeGreaterThanOrEqual(least)
      expect(ratio).toBeLessThan(least + 0.25)
    }
    expect(fixContrast(rgb('#ff0000'), rgb('#777777'), 7)).toBeUndefined()
    // a background under see-through text changes the text too
    for (const [text, alpha, back] of [
      ['#ff0000', 0.6, '#ffff00'],
      ['#000000', 0.5, '#cccccc'],
      ['#000000', 0.5, '#ffffff'],
    ] as const) {
      const over = (made: Rgb) => layOver({ rgb: rgb(text), alpha }, made)
      const hex = fixContrast(rgb(back), over, 4.5)
      if (hex) expect(contrast(rgb(hex), over(rgb(hex)))).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('sees through a colour to what is behind it', () => {
    expect(hexOf(layOver(readColour('#00000080')!, [255, 255, 255]))).toBe('#7f7f7f')
  })
})

describe('colour blindness', () => {
  it('leaves greys alone and changes the rest', () => {
    for (const sight of ['protan', 'deutan', 'tritan', 'grey'] as const) {
      expect(distance(seenAs([128, 128, 128], sight), [128, 128, 128])).toBeLessThan(0.5)
      // red looks nearly the same to somebody who only lacks blue
      const own: [number, number, number] = sight === 'tritan' ? [0, 0, 255] : [255, 0, 0]
      expect(distance(seenAs(own, sight), own)).toBeGreaterThan(3)
    }
  })
  it('does the same to a picture', () => {
    const data = new Uint8ClampedArray([200, 30, 90, 77, 0, 255, 10, 255])
    const made = pictureAs({ data, width: 2, height: 1 }, 'deutan')
    seenAs([200, 30, 90], 'deutan').forEach((v, i) =>
      expect(Math.abs(made.data[i] - v)).toBeLessThan(1.5),
    )
    expect(made.data[3]).toBe(77)
  })
  it('points out pairs that get mixed up', () => {
    const found = mixups(['#d62728', '#8c7a1a', '#0000ff'])
    expect(found.some(({ one, other }) => one === '#d62728' && other === '#8c7a1a')).toBe(true)
    expect(mixups(['#000000', '#ffffff', '#0055ff'])).toEqual([])
    expect(mixups(['#777777', '#7a7a7a'])).toEqual([{ one: '#777777', other: '#7a7a7a' }])
    expect(mixups(['#ff0000', '#ff0000'])).toHaveLength(1)
  })
})
