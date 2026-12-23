import { describe, expect, it } from 'vitest'
import { allShifts, cipherText } from './cipher'
import { FANCY_STYLES, plainLetters } from './fancy'
import { loremText, type LoremOptions } from './lorem'
import { fromMorse, isMorse, morseBeats, morseSound, secondsOf, toMorse } from './morse'
import { MOST_LETTERS, repeatText } from './repeat'

const lorem = (given: Partial<LoremOptions>) =>
  loremText({
    language: 'latin',
    unit: 'paragraphs',
    amount: 3,
    classic: true,
    html: false,
    seed: 1,
    ...given,
  })

describe('loremText', () => {
  it('gives exactly as much as asked', () => {
    for (const language of ['latin', 'english', 'hindi'] as const) {
      for (const amount of [1, 7, 100]) {
        expect(lorem({ language, unit: 'words', amount }).split(/\s+/)).toHaveLength(amount)
        expect(lorem({ language, unit: 'sentences', amount }).match(/[.।]/g)).toHaveLength(amount)
        expect(lorem({ language, amount }).split('\n\n')).toHaveLength(amount)
      }
    }
  })
  it('starts as people expect, when asked', () => {
    expect(lorem({})).toMatch(/^Lorem ipsum dolor sit amet, /)
    expect(lorem({ classic: false })).not.toMatch(/^Lorem ipsum dolor sit amet, /)
  })
  it('is another text with another number, and the same with the same', () => {
    expect(lorem({ seed: 2 })).not.toBe(lorem({}))
    expect(lorem({ seed: 2 })).toBe(lorem({ seed: 2 }))
  })
  it('can be HTML', () =>
    expect(lorem({ html: true, amount: 2 })).toMatch(/^<p>.+<\/p>\n<p>.+<\/p>$/))
})

describe('fancy letters', () => {
  const text = 'Sphinx of Black Quartz, judge my vow 0123456789 Café\nनमस्ते 😀'
  it.each(FANCY_STYLES.map((style) => [style.name, style] as const))(
    '%s comes back',
    (_, style) => {
      const made = style.make(text)
      expect(made).not.toBe(text)
      expect(plainLetters(made).toLowerCase()).toBe(text.toLowerCase())
    },
  )
  it('gives every letter a sign of its own', () => {
    const letters = [...'abcdefghijklmnopqrstuvwxyz']
    for (const { name, make } of FANCY_STYLES) {
      const made = letters.map(make)
      expect(new Set(made).size, name).toBe(26)
      expect(made.join(''), name).not.toContain('undefined')
    }
  })
  it('leaves ordinary text alone', () => {
    const plain = 'Hello, world! d’accord ʃ [x] über 5² H₂O “q”'
    expect(plainLetters(plain).replace('5²', '5²')).toBe(plain.replace('²', '2'))
  })
})

describe('repeatText', () => {
  it('repeats', () => {
    expect(repeatText('ab', { times: 3, between: ', ', numbered: false })).toBe('ab, ab, ab')
    expect(repeatText('ab', { times: 2, between: '\n', numbered: true })).toBe('1. ab\n2. ab')
  })
  it('stops before it is too much', () => {
    expect(() =>
      repeatText('x'.repeat(1000), { times: 1_000_000, between: '', numbered: false }),
    ).toThrow(/Up to 5,000 times/)
    expect(MOST_LETTERS).toBe(5_000_000)
  })
})

describe('Morse code', () => {
  it('writes and reads', () => {
    expect(toMorse('SOS help').text).toBe('... --- ... / .... . .-.. .--.')
    const text =
      'THE QUICK BROWN FOX, JUMPS 0123456789 (OVER) A/B: \'C\' "D" = + @ ? ! & ; _ $ -\nÄ É Ñ Ö Ü.'
    const made = toMorse(text)
    expect(made.unknown).toEqual([])
    expect(fromMorse(made.text)).toEqual({ text, unknown: [] })
  })
  it('names what it cannot write, and strips accents it can', () => {
    expect(toMorse('ç न')).toEqual({ text: '-.-.', unknown: ['न'] })
    expect(fromMorse('... ........').unknown).toEqual(['........'])
  })
  it('reads other ways to write it', () => {
    expect(fromMorse('•••  −−−  •••').text).toBe('SOS')
    expect(fromMorse('.- | -...').text).toBe('A B')
    expect(fromMorse('.-       -...').text).toBe('A B')
    expect(isMorse('... --- ...')).toBe(true)
    expect(isMorse('so... what')).toBe(false)
    expect(isMorse('')).toBe(false)
  })
  it('sounds for as long as it should', () => {
    // PARIS and the gap after it are 50 units: that is what a word a minute means
    const code = toMorse('PARIS PARIS').text
    const units = morseBeats(code).reduce((sum, b) => sum + b.units, 0)
    expect(units).toBe(50 + 43)
    expect(secondsOf(code, 20)).toBeCloseTo(93 * 0.06)
    const { channels, sampleRate } = morseSound('.', { pace: 12, tone: 600 })
    expect(channels[0].length / sampleRate).toBeCloseTo(0.3, 2)
    expect(Math.max(...channels[0])).toBeLessThanOrEqual(0.6)
    expect(morseBeats('')).toEqual([])
  })
})

describe('ciphers', () => {
  const base = { back: false, shift: 3, key: 'LEMON' }
  it('gives the known answers', () => {
    expect(cipherText('Hello, World!', { ...base, kind: 'rot13' })).toBe('Uryyb, Jbeyq!')
    expect(cipherText('Xyz é', { ...base, kind: 'caesar' })).toBe('Abc é')
    expect(cipherText('Wizard', { ...base, kind: 'atbash' })).toBe('Draziw')
    expect(cipherText('ATTACK AT DAWN', { ...base, kind: 'vigenere' })).toBe('LXFOPV EF RNHR')
  })
  it('comes back', () => {
    const text = 'The Quick, brown FOX! नमस्ते'
    for (const kind of ['rot13', 'caesar', 'atbash', 'vigenere'] as const) {
      const made = cipherText(text, { ...base, kind })
      expect(cipherText(made, { ...base, kind, back: true })).toBe(text)
    }
  })
  it('needs a key with letters', () => {
    expect(() => cipherText('a', { ...base, kind: 'vigenere', key: '12' })).toThrow(
      /at least one letter/,
    )
  })
  it('finds the likely shift', () => {
    const made = allShifts(
      cipherText('This is an ordinary sentence in English, with enough letters', {
        ...base,
        kind: 'caesar',
        shift: 17,
      }),
    )
    expect(made).toHaveLength(25)
    expect(made.toSorted((a, b) => a.distance - b.distance)[0].shift).toBe(17)
  })
})
