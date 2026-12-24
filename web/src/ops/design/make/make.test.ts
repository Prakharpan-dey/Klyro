import { describe, expect, it } from 'vitest'
import { pictureToText, type ArtOptions } from './art'
import { BARCODES, barcodeSvg, checkDigit, code128Values, makeBarcode } from './barcode'

describe('barcodes', () => {
  it('works out the check digit, as in published examples', () => {
    expect([
      checkDigit('400638133393'),
      checkDigit('7351353'),
      checkDigit('03600029145'),
      checkDigit('1540014128876'),
    ]).toEqual([1, 7, 2, 3])
    expect(makeBarcode('ean13', '978-0-306-40615').text).toBe('9780306406157')
    expect(() => makeBarcode('ean13', '4006381333932')).toThrow(/should be 1, not 2/)
    expect(() => makeBarcode('ean8', '123')).toThrow(/needs 7 digits.*There are 3/)
    expect(() => makeBarcode('upca', '12a')).toThrow(/only digits/)
  })
  it('draws EAN-13 bar by bar', () => {
    expect(makeBarcode('ean13', '4006381333931').bars).toBe(
      '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101',
    )
  })
  it('gives each kind its full width', () => {
    const widths = BARCODES.map(({ value, example }) => makeBarcode(value, example).bars.length)
    expect(widths).toEqual([95, 67, 95, 134, 259, 241])
  })
  it('puts pairs of digits together in Code 128', () => {
    expect(code128Values('PJJ123C')).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55])
    expect(code128Values('1234')).toEqual([105, 12, 34, 82])
    expect(code128Values('12345').slice(0, 5)).toEqual([104, 17, 99, 23, 45])
    expect(code128Values('A\tb').slice(0, 5)).toEqual([103, 33, 73, 100, 66])
    expect(() => code128Values('é')).toThrow(/no sign for é/)
  })
  it('knows what Code 39 cannot hold', () => {
    expect(makeBarcode('code39', 'abc').text).toBe('ABC')
    expect(() => makeBarcode('code39', 'a*b')).toThrow(/no sign for \*/)
    expect(() => makeBarcode('code39', '')).toThrow(/Type what/)
  })
  it('draws a picture without bad numbers', () => {
    for (const { value, example } of BARCODES) {
      for (const words of [true, false]) {
        const { svg, width, height } = barcodeSvg(makeBarcode(value, example), {
          size: 100,
          words,
          ink: '#000000',
          paper: '#ffffff',
        })
        expect(svg).not.toMatch(/NaN|undefined/)
        expect(width).toBeGreaterThan(15)
        expect(height).toBeGreaterThan(10)
      }
    }
    // the size every shop scanner is set for
    expect(
      barcodeSvg(makeBarcode('ean13', '4006381333931'), {
        size: 100,
        words: true,
        ink: '#000',
        paper: '#fff',
      }).width,
    ).toBeCloseTo(37.29)
  })
  it('leaves ten thin bars empty inside the frame of a box', () => {
    const code = makeBarcode('itf14', '1890123456789')
    const { svg, width } = barcodeSvg(code, { size: 100, words: true, ink: '#000', paper: '#fff' })
    // counted in halves of a thin bar, as a thick one is two and a half
    const first = Number(/<path shape-rendering="crispEdges" d="M([\d.]+)/.exec(svg)![1])
    expect(first - 4.8).toBeCloseTo(20 * code.thin, 2)
    expect(width).toBeCloseTo((code.bars.length + 40) * code.thin + 9.6, 2)
  })
  it('writes long ones in more lines and loses nothing', () => {
    const text = '123456789012345678901234567890'.repeat(2)
    for (const size of [50, 100, 300]) {
      const { svg, width } = barcodeSvg(makeBarcode('code128', text), {
        size,
        words: true,
        ink: '#000',
        paper: '#fff',
      })
      const parts = Array.from(svg.matchAll(/<text[^>]*>([^<]*)/g), ([, part]) => part)
      expect(parts.join('')).toBe(text)
      const letter = Number(/font-size="([\d.]+)/.exec(svg)![1])
      for (const part of parts) expect(part.length * letter * 0.6).toBeLessThan(width)
    }
  })
  it('writes signs of text so that they cannot end the drawing', () => {
    expect(
      barcodeSvg(makeBarcode('code128', '<&"'), {
        size: 100,
        words: true,
        ink: '#000',
        paper: '#fff',
      }).svg,
    ).toContain('>&lt;&amp;"<')
  })
})

describe('text art', () => {
  const picture = (rows: string[]) => {
    const [height, width] = [rows.length, rows[0].length]
    const data = new Uint8ClampedArray(width * height * 4)
    rows
      .join('')
      .split('')
      .forEach((sign, i) => {
        data.fill(sign === '#' ? 0 : 255, i * 4, i * 4 + 3)
        data[i * 4 + 3] = sign === ' ' ? 0 : 255
      })
    return { data, width, height }
  }
  const options: ArtOptions = { signs: 'letters', own: '', width: 4, dark: false, contrast: 0 }
  const square = picture([
    '####....',
    '####....',
    '........',
    '........',
    '....####',
    '....####',
    '....####',
    '....####',
  ])
  it('puts dark signs where the picture is dark', () => {
    expect(pictureToText(square, options)).toBe('++\n  @@\n')
    expect(pictureToText(square, { ...options, dark: true })).toBe('++@@\n@@\n')
    expect(pictureToText(square, { ...options, signs: 'own', own: '-X' })).toBe('XX--\n--XX\n')
    expect(pictureToText(square, { ...options, signs: 'dots' })).toBe('⠛⠛\n⠀⠀⣿⣿\n')
  })
  it('leaves see-through parts empty either way', () => {
    const empty = picture(['    ', '    '])
    expect(pictureToText(empty, options)).toBe('')
    expect(pictureToText(empty, { ...options, dark: true })).toBe('')
  })
  it('needs two signs', () => {
    expect(() => pictureToText(square, { ...options, signs: 'own', own: 'x' })).toThrow(
      /at least two/,
    )
  })
})
