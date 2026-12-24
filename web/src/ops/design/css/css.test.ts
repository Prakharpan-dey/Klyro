import { describe, expect, it } from 'vitest'
import {
  blobRadius,
  buttonContrast,
  buttonCss,
  glassCss,
  radiusCss,
  shadowCss,
  SHADOW_IDEAS,
  withAlpha,
  type ButtonStyle,
} from './effects'
import { gradientCss, gradientPicture, gradientSvg, type Gradient } from './gradient'
import {
  latticeOf,
  PATTERNS,
  dataUrl,
  patternCss,
  patternSvg,
  type PatternOptions,
} from './pattern'
import {
  columnWidths,
  fluidAt,
  fluidSize,
  readSize,
  scaleCss,
  spaceScale,
  toRem,
  typeScale,
  zoomTrouble,
} from './sizes'

const base: Gradient = {
  kind: 'linear',
  angle: 90,
  smooth: false,
  base: '#ffffff',
  stops: [
    { colour: '#0000ff', at: 100 },
    { colour: '#ff0000', at: 0 },
  ],
  spots: [{ colour: '#ff0000', x: 0, y: 0 }],
}
const pixel = (g: Gradient, w: number, h: number, x: number, y: number) => {
  const { data } = gradientPicture(g, w, h)
  return [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)]
}

describe('gradients', () => {
  it('are written in order, with a plain line for older browsers', () => {
    expect(gradientCss(base)).toBe(
      'background: linear-gradient(90deg, #ff0000 0%, #0000ff 100%);\n',
    )
    expect(gradientCss({ ...base, smooth: true }).split('\n')[1]).toBe(
      'background: linear-gradient(in oklab 90deg, #ff0000 0%, #0000ff 100%);',
    )
    expect(gradientCss({ ...base, kind: 'conic', angle: 45 })).toContain(
      'conic-gradient(from 45deg, ',
    )
    expect(gradientCss({ ...base, kind: 'mesh' })).toContain(
      'radial-gradient(farthest-corner at 0% 0%, #ff0000 0%, #ff000000 60%)',
    )
  })
  it('go the right way as a picture', () => {
    expect(pixel(base, 100, 10, 0, 5)[0]).toBeGreaterThan(250)
    expect(pixel(base, 100, 10, 99, 5)[2]).toBeGreaterThan(250)
    expect(pixel({ ...base, angle: 0 }, 10, 100, 5, 99)[0]).toBeGreaterThan(250)
    expect(pixel({ ...base, kind: 'radial' }, 100, 100, 50, 50)[0]).toBeGreaterThan(250)
    expect(pixel({ ...base, kind: 'conic', angle: 0 }, 100, 100, 52, 0)[0]).toBeGreaterThan(240)
    expect(pixel({ ...base, kind: 'conic', angle: 0 }, 100, 100, 48, 0)[2]).toBeGreaterThan(240)
  })
  it('fade to nothing without turning grey', () => {
    const fade = {
      ...base,
      stops: [
        { colour: '#ff0000', at: 0 },
        { colour: '#00000000', at: 100 },
      ],
    }
    const [r, g, , a] = pixel(fade, 100, 1, 50, 0)
    expect([r, g]).toEqual([255, 0])
    expect(a).toBeGreaterThan(110)
  })
  it('are an SVG where SVG can do it', () => {
    expect(gradientSvg({ ...base, kind: 'conic' }, 10, 10)).toBeUndefined()
    expect(gradientSvg(base, 100, 50)).toContain('x1="0" y1="25" x2="100" y2="25"')
    expect(gradientSvg({ ...base, smooth: true }, 100, 50)!.match(/<stop /g)!.length).toBe(41)
  })
})

describe('patterns', () => {
  const options: PatternOptions = {
    kind: 'dots',
    back: '#ffffff',
    front: '#000000',
    size: 20,
    weight: 50,
    angle: 0,
  }
  it.each(PATTERNS.map(({ value }) => value))(
    '%s hold no bad numbers and no quotes that end the address',
    (kind) => {
      for (const angle of [0, 45, 90]) {
        const css = patternCss({ ...options, kind, angle })
        const svg = patternSvg({ ...options, kind, angle }, 300, 200)
        expect(css + svg).not.toMatch(/NaN|undefined|Infinity/)
        const inside = /url\("([^"]*)"\);\n$/.exec(css)?.[1]
        if (inside) expect(inside).not.toMatch(/[#<>\s]\s*$|#|</)
      }
    },
  )
  it('writes an address that reads back', () => {
    const svg = '<svg a="50%" b="#fff"/>'
    expect(decodeURIComponent(dataUrl(svg).slice('data:image/svg+xml,'.length))).toBe(
      svg.replace(/"/g, "'"),
    )
  })
})

describe('turned patterns', () => {
  it('fit into whole squares at every angle', () => {
    for (let angle = 0; angle <= 180; angle += 5) {
      for (const size of [4, 7, 24, 120]) {
        const { angle: real, cell, side } = latticeOf(angle, size)
        expect(Math.abs(real - angle)).toBeLessThan(6)
        expect(Math.abs(cell - size)).toBeLessThan(0.51)
        expect(Number.isInteger(side)).toBe(true)
        // one side of the square, seen from the turned cells, is a whole number of them both ways
        const turn = (real * Math.PI) / 180
        for (const part of [(side * Math.cos(turn)) / cell, (side * Math.sin(turn)) / cell]) {
          expect(Math.abs(part - Math.round(part))).toBeLessThan(1e-9)
        }
      }
    }
  })
  it('keep a hard edge where two colours meet', () => {
    const stops = [
      { colour: '#ff0000', at: 50 },
      { colour: '#0000ff', at: 50 },
    ]
    expect(
      gradientSvg({ ...base, smooth: true, stops }, 100, 50)!.match(/offset="50%"/g),
    ).toHaveLength(2)
  })
})

describe('effects', () => {
  it('writes shadows for boxes and for text', () => {
    const [shadow] = SHADOW_IDEAS[3].shadows
    expect(shadowCss([shadow])).toBe('box-shadow: 6px 6px 0 rgb(0 0 0 / 100%);\n')
    expect(shadowCss([{ ...shadow, spread: 3, inside: true }])).toContain('inset 6px 6px 0 3px')
    expect(shadowCss([{ ...shadow, spread: 3, inside: true }], true)).toBe(
      'text-shadow: 6px 6px 0 rgb(0 0 0 / 100%);\n',
    )
    expect(shadowCss([])).toBe('box-shadow: none;\n')
    expect(withAlpha('#ff8800', 12.5)).toBe('rgb(255 136 0 / 12.5%)')
  })
  it('writes corners as short as they go', () => {
    expect(radiusCss([8, 8, 8, 8], 'px')).toBe('border-radius: 8px;\n')
    expect(radiusCss([8, 0, 8, 0], 'px')).toBe('border-radius: 8px 0;\n')
    expect(radiusCss([1, 2, 3, 2], '%')).toBe('border-radius: 1% 2% 3%;\n')
    expect(radiusCss([1, 2, 3, 4], 'px')).toBe('border-radius: 1px 2px 3px 4px;\n')
  })
  it('makes blobs whose sides add up', () => {
    expect(blobRadius(1, 60)).toBe(blobRadius(1, 60))
    expect(blobRadius(1, 0)).toBe('50% 50% 50% 50% / 50% 50% 50% 50%')
    const [a, b, c, d, e, f, g, h] = blobRadius(9, 100).match(/\d+/g)!.map(Number)
    expect([a + b, c + d, e + h, f + g]).toEqual([100, 100, 100, 100])
  })
  it('writes glass that Safari knows too', () => {
    const css = glassCss({
      colour: '#ffffff',
      cover: 20,
      blur: 12,
      saturation: 150,
      radius: 16,
      edge: true,
    })
    expect(css).toContain('-webkit-backdrop-filter: blur(12px) saturate(150%);')
    expect(css).toContain('border: 1px solid rgb(255 255 255 / 40%);')
  })
  it('counts the contrast of a button in all its states', () => {
    const style: ButtonStyle = {
      back: '#0055ff',
      text: '#ffffff',
      size: 16,
      padX: 20,
      padY: 10,
      radius: 8,
      look: 'filled',
      bold: true,
    }
    expect(buttonContrast(style)).toBeGreaterThan(4.5)
    expect(buttonContrast({ ...style, back: '#ffdd00' })).toBeLessThan(2)
    expect(buttonCss(style)).toContain('font: 600 1rem / 1.25')
    expect(buttonCss({ ...style, look: 'outline' })).toContain('border: 2px solid #0055ff')
  })
})

describe('sizes', () => {
  it('changes units', () => {
    expect(toRem(24, 16)).toBe('1.5rem')
    expect(['24', '1.5rem', '150%', '18pt', '1in', '.5em'].map((t) => readSize(t, 16))).toEqual([
      24, 24, 24, 24, 96, 8,
    ])
    expect(readSize('12 apples', 16)).toBeUndefined()
  })
  it('grows with the window between two widths', () => {
    const fluid = { small: 16, large: 24, narrow: 320, wide: 1280, base: 16 }
    expect(fluidSize(fluid)).toBe('clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)')
    expect([200, 320, 800, 1280, 2000].map((w) => fluidAt(fluid, w))).toEqual([16, 16, 20, 24, 24])
    // what the CSS works out to in the middle
    expect(0.8333 * 16 + 0.008333 * 800).toBeCloseTo(20, 1)
    expect(fluidSize({ ...fluid, small: 24, large: 16 })).toBe(
      'clamp(1rem, 1.6667rem - 0.8333vw, 1.5rem)',
    )
    expect(zoomTrouble({ ...fluid, large: 41 })).toBe(true)
  })
  it('makes scales and columns', () => {
    expect(typeScale(16, 1.25).map(({ px }) => Math.round(px))).toEqual([
      10, 13, 16, 20, 25, 31, 39, 49, 61,
    ])
    expect(scaleCss(spaceScale(16).slice(0, 1), 'space', 16)).toBe(
      ':root {\n  --space-1: 0.25rem; /* 4px */\n}\n',
    )
    const widths = columnWidths({ width: 1200, columns: 12, gap: 24, margin: 24 })
    expect(widths[0]).toBeCloseTo(74)
    expect(widths[11]).toBeCloseTo(1152)
  })
})
