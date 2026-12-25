import { describe, expect, it } from 'vitest'
import { fits, groups, hasHindi, keepDrawable, leftOut, pieces } from './letters'

describe('pieces', () => {
  it('splits mixed text where the font changes, and loses nothing', () => {
    const text = 'Price: ₹1,499 (कर सहित) for क्‍ष.'
    expect(pieces(text).filter((piece) => piece.hindi)).toEqual([
      { text: '₹', hindi: true },
      { text: 'कर सहित', hindi: true },
      { text: 'क्‍ष', hindi: true },
    ])
    expect(
      pieces(text)
        .map((piece) => piece.text)
        .join(''),
    ).toBe(text)
  })

  it('leaves plain text in one piece', () => {
    expect(pieces('Plain “text” €5')).toEqual([{ text: 'Plain “text” €5', hindi: false }])
    expect(pieces('')).toEqual([])
    expect(hasHindi('Plain “text” €5')).toBe(false)
  })
})

describe('keepDrawable', () => {
  it('keeps joiners inside Hindi and drops them elsewhere', () => {
    expect(keepDrawable('a\u200db क्\u200dष')).toBe('ab क्\u200dष')
  })

  it('swaps look-alikes and drops what is never seen, without a word', () => {
    const lost: string[] = []
    const text = 'a\u2003b\u2011c cafe\u0301 अन्त\u00adर्राष्ट्रीय\u0007\u0093 \ufeffक\u200b'
    expect(keepDrawable(text, (sign) => lost.push(sign))).toBe('a b-c café अन्तर्राष्ट्रीय क')
    expect(lost).toEqual([])
  })

  it('passes on what it drops, whole signs and no halves', () => {
    const lost: string[] = []
    expect(keepDrawable('Hi 😀 தமிழ் हिन्दी', (sign) => lost.push(sign))).toBe('Hi   हिन्दी')
    expect(lost.join('')).toBe('😀தமிழ்')
    expect(lost[0]).toBe('😀')
  })
})

describe('groups', () => {
  it.each([
    ['क्षेत्र', ['क्षे', 'त्र']],
    ['विद्यार्थी', ['वि', 'द्या', 'र्थी']],
    ['हिन्दी', ['हि', 'न्दी']],
    ['क्‌ष', ['क्‌ष']],
    ['ज़्यादा', ['ज़्या', 'दा']],
    ['अँधेरा', ['अँ', 'धे', 'रा']],
    ['जगत्', ['ज', 'ग', 'त्']],
    ['₹५०', ['₹', '५', '०']],
    ['abc', ['a', 'b', 'c']],
  ])('keeps the letters of %s that are drawn as one together', (word, parts) => {
    expect(groups(word)).toEqual(parts)
  })

  it('loses nothing, whatever it is given', () => {
    for (const text of ['ािक', '्‍', 'क\nख', 'a़b', '😀क']) expect(groups(text).join('')).toBe(text)
  })
})

describe('fits', () => {
  const measure = (text: string) => text.length
  it('cuts Latin at the last letter that fits, and always takes one', () => {
    expect(fits('abcdef', measure, 4)).toBe(4)
    expect(fits('abcdef', measure, 0)).toBe(1)
  })
  it('never cuts through a syllable', () => {
    const word = 'विद्यार्थी'
    expect(word.slice(0, fits(word, measure, 7))).toBe('विद्या')
    expect(word.slice(0, fits(word, measure, 0))).toBe('वि')
  })
})

describe('leftOut', () => {
  it('names what is missing, and counts signs as people do', () => {
    expect(leftOut('அஆ😀')).toBe(
      '3 characters were left out, as the fonts here do not have them: Tamil, emoji.',
    )
    expect(leftOut('✓')).toMatch(/^1 character was left out.*have it: /)
  })
  it('says nothing about what cannot be seen', () => {
    expect(leftOut('')).toBeUndefined()
    expect(leftOut('\u200b\u200d\ufeff\ufe0f')).toBeUndefined()
  })
})
