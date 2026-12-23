import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from './base64'
import { fromBase32, fromBytesText, toBase32, toBytesText, type ByteStyle } from './bytes'
import { escapeHtml, unescapeHtml } from './entities'
import { basePrefix, fixedSizes, grouped, readNumber, writeNumber } from './number'
import { readable } from './readable'
import { findHidden, mixedWords, removeHidden, textFacts } from './unicode'
import { decodeUrl, encodeUrl } from './url'

const bytes = (text: string) => new TextEncoder().encode(text)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const SAMPLE = 'Café ñ हिन्दी 👩‍🚀 "a"\n\t<b>'

describe('Base64 and Base32', () => {
  // RFC 4648, section 10
  it.each([
    ['', '', ''],
    ['f', 'Zg==', 'MY======'],
    ['fo', 'Zm8=', 'MZXQ===='],
    ['foo', 'Zm9v', 'MZXW6==='],
    ['foob', 'Zm9vYg==', 'MZXW6YQ='],
    ['fooba', 'Zm9vYmE=', 'MZXW6YTB'],
    ['foobar', 'Zm9vYmFy', 'MZXW6YTBOI======'],
  ])('writes and reads "%s" as the standard does', (plain, b64, b32) => {
    expect(toBase64(bytes(plain))).toBe(b64)
    expect(toBase32(bytes(plain))).toBe(b32)
    expect(text(fromBase64(b64))).toBe(plain)
    expect(text(fromBase32(b32))).toBe(plain)
  })

  it('brings back every byte of a large file, wrapped or safe for links', () => {
    const data = Uint8Array.from({ length: 100_003 }, (_, i) => (i * 31) % 256)
    for (const options of [{}, { urlSafe: true }, { wrap: 76 }]) {
      expect(fromBase64(toBase64(data, options))).toEqual(data)
    }
  })

  it('reads what people paste: data links, spaces and missing padding', () => {
    expect(text(fromBase64('data:text/plain;base64,SGk'))).toBe('Hi')
    expect(text(fromBase64(' SG\nk= '))).toBe('Hi')
    expect(fromBase32('jbsw y3dp-ehpk 3pxp')).toHaveLength(10)
  })

  it('says where a mistake is', () => {
    expect(() => fromBase64('SGk=\nSGk')).toThrow('= can only come at the end')
    expect(() => fromBase64('SGk\nSG!k')).toThrow('"!" is not part of Base64 (line 2, column 3)')
    expect(() => fromBase64('SGkaa')).toThrow('cut short')
    expect(() => fromBase32('JB1W')).toThrow('"1" is not part of Base32')
    expect(() => fromBase32('A')).toThrow('cut short')
  })
})

describe('bytes as numbers', () => {
  it('goes there and back in every style', () => {
    for (const style of ['binary', 'octal', 'decimal', 'hex', 'base32'] as ByteStyle[]) {
      for (const between of [' ', '', ', ', '\n'] as const) {
        const written = toBytesText(bytes(SAMPLE), { style, between })
        expect(text(fromBytesText(written, style)), `${style} "${between}"`).toBe(SAMPLE)
      }
    }
  })

  it('reads the forms code uses', () => {
    expect(text(fromBytesText('0x48, 0x69', 'hex'))).toBe('Hi')
    expect(text(fromBytesText('\\x48\\x69', 'hex'))).toBe('Hi')
    expect(text(fromBytesText('[72, 105]', 'decimal'))).toBe('Hi')
    expect(text(fromBytesText('48:69', 'hex'))).toBe('Hi')
  })

  it('refuses what is not a byte', () => {
    expect(() => fromBytesText('72 256', 'decimal')).toThrow('more than one byte')
    expect(() => fromBytesText('0102', 'binary')).toThrow('is not binary')
    expect(() => fromBytesText('010101010', 'binary')).toThrow('groups of 8')
  })

  it('tells text from other files', () => {
    expect(readable(bytes('hé')).text).toBe('hé')
    const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)
    expect(readable(png)).toMatchObject({ ending: '-decoded.png', bytes: png })
    expect(readable(Uint8Array.of(0xff, 0, 1)).ending).toBe('-decoded.bin')
  })
})

describe('addresses', () => {
  const value = { part: 'value', plus: false } as const
  const address = { part: 'address', plus: false } as const

  it('encodes one value in full', () => {
    expect(encodeUrl("a b&c=d/é'(1)", value).text).toBe('a%20b%26c%3Dd%2F%C3%A9%27%281%29')
    expect(encodeUrl('a b', { ...value, plus: true }).text).toBe('a+b')
  })

  it('keeps an address together, and what is encoded already', () => {
    expect(encodeUrl('http://x.y/é a?q=50%25&r=[1]#t', address).text).toBe(
      'http://x.y/%C3%A9%20a?q=50%25&r=[1]#t',
    )
  })

  it('does each line by itself', () => {
    expect(encodeUrl('a b\r\nc d', value).text).toBe('a%20b\r\nc%20d')
  })

  it('decodes what it can and leaves the rest', () => {
    expect(decodeUrl(encodeUrl(SAMPLE, value).text, value).text).toBe(SAMPLE)
    expect(decodeUrl('a+b%20c', value).text).toBe('a+b c')
    expect(decodeUrl('a+b%20c', { ...value, plus: true }).text).toBe('a b c')
    expect(decodeUrl('%E9t%C3%A9', value)).toEqual({
      text: '%E9té',
      notes: ['One code is not UTF-8 text and was left as written.'],
    })
    expect(decodeUrl('100% %41', value).text).toBe('100% A')
  })
})

describe('HTML entities', () => {
  it('escapes what HTML needs, or more', () => {
    expect(escapeHtml('<a href="x">é & \'</a>', { what: 'needed', style: 'name' })).toBe(
      '&lt;a href=&quot;x&quot;&gt;é &amp; &#39;&lt;/a&gt;',
    )
    expect(escapeHtml('é€😀…', { what: 'all', style: 'name' })).toBe(
      '&eacute;&euro;&#128512;&hellip;',
    )
    expect(escapeHtml('é😀', { what: 'all', style: 'hex' })).toBe('&#xE9;&#x1F600;')
  })

  it('reads them the way browsers do', () => {
    expect(unescapeHtml('&copy2026 &notit; &notin; &#128; &#x0; &AMP;').text).toBe(
      '©2026 ¬it; ∉ € \uFFFD &',
    )
    expect(unescapeHtml('a &nope; b & c')).toEqual({ text: 'a &nope; b & c', unknown: ['&nope;'] })
  })

  it('goes there and back', () => {
    for (const style of ['name', 'decimal', 'hex'] as const) {
      expect(unescapeHtml(escapeHtml(SAMPLE, { what: 'all', style })).text).toBe(SAMPLE)
    }
  })
})

describe('number bases', () => {
  it('converts without rounding', () => {
    const long = '123456789012345678901234567890'
    const value = readNumber(long, 10)
    for (let base = 2; base <= 36; base++) {
      expect(readNumber(writeNumber(value, base), base)).toBe(value)
    }
    expect(writeNumber(readNumber('-ff', 16), 2)).toBe('-11111111')
  })

  it('reads prefixes and separators', () => {
    expect(basePrefix(' 0xFF')).toBe(16)
    expect(readNumber('0xFF', 16)).toBe(255n)
    expect(readNumber('1_000_000 000', 10)).toBe(1000000000n)
  })

  it('explains what is wrong', () => {
    expect(() => readNumber('102', 2)).toThrow('"2" is not a digit in base 2, which uses 0 to 1')
    expect(() => readNumber('g', 16)).toThrow('0 to 9 and A to F')
    expect(() => readNumber('1.5', 10)).toThrow('Whole numbers only')
  })

  it('shows how a computer holds it', () => {
    expect(fixedSizes(-1n)[0]).toEqual({ bits: 8, hex: 'FF', signed: '-1', unsigned: '255' })
    expect(fixedSizes(200n)[0]).toMatchObject({ signed: '-56', unsigned: '200' })
    expect(fixedSizes(300n).map(({ bits }) => bits)).toEqual([16, 32, 64])
    expect(grouped('-1234567', 3)).toBe('-1 234 567')
  })
})

describe('characters', () => {
  it('finds hidden ones and says where', () => {
    const [found] = findHidden('ab\ncd\u200Be\u200B')
    expect(found).toEqual({
      name: 'Zero width space',
      code: 'U+200B',
      count: 2,
      line: 2,
      column: 3,
    })
    expect(removeHidden('a\u200Bb\u00A0c\u202Ed')).toBe('ab cd')
  })

  it('leaves those that belong to the writing', () => {
    for (const fine of [
      '👩‍🚀',
      '❤️',
      'क्‍ष',
      '🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}',
      'a\tb\r\n',
    ]) {
      expect(findHidden(fine), fine).toEqual([])
      expect(removeHidden(fine)).toBe(fine)
    }
  })

  it('counts the way people do', () => {
    expect(textFacts('👩‍🚀é')).toMatchObject({ characters: 2, codePoints: 4, bytes: 13 })
  })

  it('spots look-alike letters', () => {
    expect(mixedWords('p\u0430ypal мир paypal')).toEqual(['p\u0430ypal'])
  })
})
