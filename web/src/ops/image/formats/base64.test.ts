import { describe, expect, it } from 'vitest'
import {
  base64ToBytes,
  Base64Error,
  bytesToBase64,
  dataUri,
  decodeImageText,
  encodedLength,
  encodeSnippet,
  encodeType,
  isComplete,
  parseBase64Input,
  sniffImageType,
} from './base64'

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82,
])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 0xff, 0xd9])
const text = (s: string) => new TextEncoder().encode(s)

describe('bytesToBase64', () => {
  it('matches the standard encoding', () => {
    expect(bytesToBase64(text('Man'))).toBe('TWFu')
    expect(bytesToBase64(text('Ma'))).toBe('TWE=')
    expect(bytesToBase64(text('M'))).toBe('TQ==')
    expect(bytesToBase64(new Uint8Array())).toBe('')
  })

  it('survives inputs bigger than one slice', () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 251)
    expect(base64ToBytes(bytesToBase64(big))).toEqual(big)
  })

  it('predicts its own length', () => {
    for (const n of [0, 1, 2, 3, 4, 100, 1001]) {
      expect(bytesToBase64(new Uint8Array(n)).length).toBe(encodedLength(n))
    }
  })
})

describe('encodeSnippet', () => {
  it('writes each format', () => {
    expect(dataUri('image/png', 'AAAA')).toBe('data:image/png;base64,AAAA')
    expect(encodeSnippet('uri', 'image/png', 'AAAA')).toBe('data:image/png;base64,AAAA')
    expect(encodeSnippet('base64', 'image/png', 'AAAA')).toBe('AAAA')
    expect(encodeSnippet('css', 'image/png', 'AAAA')).toBe(
      'background-image: url("data:image/png;base64,AAAA");',
    )
    expect(encodeSnippet('html', 'image/png', 'AAAA', 'Our "logo"')).toBe(
      '<img src="data:image/png;base64,AAAA" alt="Our &quot;logo&quot;">',
    )
  })
})

describe('sniffImageType', () => {
  it('knows the common formats by their first bytes', () => {
    expect(sniffImageType(PNG)?.ext).toBe('png')
    expect(sniffImageType(JPEG)?.ext).toBe('jpg')
    expect(sniffImageType(text('GIF89a....'))?.ext).toBe('gif')
    expect(sniffImageType(text('RIFF\0\0\0\0WEBPVP8 '))?.ext).toBe('webp')
    expect(sniffImageType(text('BM' + '\0'.repeat(20)))?.ext).toBe('bmp')
    expect(sniffImageType(new Uint8Array([0, 0, 1, 0, 1, 0, 16, 16]))?.ext).toBe('ico')
    expect(sniffImageType(text('\0\0\0\x1cftypavif\0\0'))?.ext).toBe('avif')
    expect(sniffImageType(text('\0\0\0\x18ftypheic\0\0'))?.ext).toBe('heic')
    expect(sniffImageType(new Uint8Array([0x49, 0x49, 0x2a, 0, 8, 0]))?.ext).toBe('tiff')
  })

  it('finds SVG behind an XML declaration and comments', () => {
    expect(sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))?.ext).toBe('svg')
    expect(
      sniffImageType(text('\uFEFF<?xml version="1.0"?>\n<!-- made by hand -->\n<svg width="1">'))
        ?.ext,
    ).toBe('svg')
  })

  it('says nothing about what it does not know', () => {
    expect(sniffImageType(text('hello world'))).toBeNull()
    expect(sniffImageType(text('%PDF-1.7'))).toBeNull()
    expect(sniffImageType(new Uint8Array())).toBeNull()
  })
})

describe('parseBase64Input', () => {
  const b64 = bytesToBase64(PNG)

  it('reads bare base64, with line breaks and spaces', () => {
    const wrapped = b64.slice(0, 8) + '\n  ' + b64.slice(8, 15) + '\r\n' + b64.slice(15)
    expect(parseBase64Input(wrapped).bytes).toEqual(PNG)
  })

  it('reads a data URI and keeps what it claimed', () => {
    const r = parseBase64Input(`data:image/png;base64,${b64}`)
    expect(r.bytes).toEqual(PNG)
    expect(r.declared).toBe('image/png')
  })

  it('takes the URI out of CSS and HTML snippets', () => {
    expect(
      parseBase64Input(`background-image: url("data:image/png;base64,${b64}");`).bytes,
    ).toEqual(PNG)
    expect(parseBase64Input(`url(data:image/png;base64,${b64})`).bytes).toEqual(PNG)
    expect(parseBase64Input(`<img src='data:image/png;base64,${b64}' alt="">`).bytes).toEqual(PNG)
    expect(parseBase64Input(`"${b64}"`).bytes).toEqual(PNG)
  })

  it('accepts URL-safe base64 and missing padding', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x01])
    const standard = bytesToBase64(bytes) // +/+/AQ==
    const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(parseBase64Input(urlSafe).bytes).toEqual(bytes)
  })

  it('reads a plain-text SVG data URI', () => {
    const r = parseBase64Input('data:image/svg+xml,%3Csvg%20xmlns%3D%22x%22%2F%3E')
    expect(new TextDecoder().decode(r.bytes)).toBe('<svg xmlns="x"/>')
    expect(r.declared).toBe('image/svg+xml')
  })

  it('explains what is wrong with bad input', () => {
    expect(() => parseBase64Input('   ')).toThrow(/nothing to decode/)
    expect(() => parseBase64Input('abc$def')).toThrow(/"\$" is not a base64 character/)
    expect(() => parseBase64Input('ab=cd')).toThrow(/padding/)
    expect(() => parseBase64Input('abcde')).toThrow(/missing/)
    expect(() => parseBase64Input('data:image/svg+xml,%E0%A4%A')).toThrow(Base64Error)
  })
})

describe('decodeImageText', () => {
  it('detects the real type from the bytes', () => {
    const r = decodeImageText(bytesToBase64(JPEG))
    expect(r.type.mime).toBe('image/jpeg')
    expect(r.mismatch).toBeUndefined()
  })

  it('flags a data URI that names the wrong type', () => {
    const r = decodeImageText(`data:image/png;base64,${bytesToBase64(JPEG)}`)
    expect(r.type.ext).toBe('jpg')
    expect(r.mismatch).toMatch(/says image\/png/)
  })

  it('lets image/jpg pass as jpeg', () => {
    expect(decodeImageText(`data:image/jpg;base64,${bytesToBase64(JPEG)}`).mismatch).toBeUndefined()
  })

  it('refuses bytes that are not a picture', () => {
    expect(() => decodeImageText(bytesToBase64(text('just some words')))).toThrow(/not a PNG/)
  })
})

describe('isComplete', () => {
  const png = (...tail: number[]) =>
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, ...tail])
  const IEND = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]
  const typeOf = (b: Uint8Array) => sniffImageType(b)!

  it('wants IEND at the end of a PNG', () => {
    expect(isComplete(png(...IEND), typeOf(png()))).toBe(true)
    expect(isComplete(png(1, 2, 3, 4, 5, 6, 7, 8), typeOf(png()))).toBe(false)
  })

  it('wants FFD9 at the end of a JPEG, ignoring zero padding', () => {
    const t = typeOf(JPEG)
    expect(isComplete(JPEG, t)).toBe(true)
    expect(isComplete(new Uint8Array([...JPEG, 0, 0]), t)).toBe(true)
    expect(isComplete(JPEG.subarray(0, 9), t)).toBe(false)
  })

  it('wants the trailer byte at the end of a GIF', () => {
    const gif = text('GIF89a\x01\x00\x01\x00;')
    expect(isComplete(gif, typeOf(gif))).toBe(true)
    expect(isComplete(gif.subarray(0, 9), typeOf(gif))).toBe(false)
  })

  it('checks the RIFF length of a WebP', () => {
    const webp = text('RIFF\x04\x00\x00\x00WEBP')
    expect(isComplete(webp, typeOf(webp))).toBe(true)
    const cut = text('RIFF\x40\x00\x00\x00WEBPVP8 ')
    expect(isComplete(cut, typeOf(cut))).toBe(false)
  })

  it('wants an SVG to close', () => {
    const svg = text('<svg xmlns="x"><rect/></svg>\n')
    expect(isComplete(svg, typeOf(svg))).toBe(true)
    expect(isComplete(text('<svg xmlns="x"/>'), typeOf(svg))).toBe(true)
    expect(isComplete(text('<svg xmlns="x"><rect'), typeOf(svg))).toBe(false)
  })

  it('makes decodeImageText refuse a picture cut short', () => {
    const full = `data:image/jpeg;base64,${bytesToBase64(JPEG)}`
    expect(decodeImageText(full).type.ext).toBe('jpg')
    expect(() => decodeImageText(bytesToBase64(JPEG.subarray(0, 9)))).toThrow(/cut short/)
  })
})

describe('encodeType', () => {
  it('uses the sniffed type when the label agrees', () => {
    expect(encodeType(JPEG, 'image/jpeg', 'a.jpg')).toEqual({ mime: 'image/jpeg' })
    expect(encodeType(JPEG, 'image/jpg', 'a.jpg')).toEqual({ mime: 'image/jpeg' })
    expect(encodeType(JPEG, '', 'a')).toEqual({ mime: 'image/jpeg' })
  })

  it('trusts the bytes over a wrong label, and says so', () => {
    const r = encodeType(PNG, 'image/jpeg', 'a.jpg')
    expect(r.mime).toBe('image/png')
    expect(r.warning).toMatch(/labelled image\/jpeg, but the bytes are PNG/)
  })

  it('warns when the bytes are no picture at all', () => {
    const r = encodeType(text('nope'), 'image/jpeg', 'not-an-image.jpg')
    expect(r.mime).toBe('image/jpeg')
    expect(r.warning).toMatch(/does not look like a picture/)
  })
})
