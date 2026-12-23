import { describe, expect, it } from 'vitest'
import { sentencesOf, wordsOf } from '../words'
import { analyzeText, syllables } from './analyze'
import { countCharacters, countForX, countText, smsParts } from './count'

const words = (text: string) => [...wordsOf(text)].map(({ word }) => word)
const sentences = (text: string) => [...sentencesOf(text)].map((s) => s.sentence.trim())

describe('words', () => {
  it.each([
    ['A well-known fact, don’t you think?', ['A', 'well-known', 'fact', 'don’t', 'you', 'think']],
    [
      'Mail me@example.com for $3.50 — today…now',
      ['Mail', 'me@example.com', 'for', '3.50', 'today', 'now'],
    ],
    ['- * -- ! 😀', []],
    ['नमस्ते, आप कैसे हैं?', ['नमस्ते', 'आप', 'कैसे', 'हैं']],
    ['مرحبا بالعالم', ['مرحبا', 'بالعالم']],
  ])('%s', (text, wanted) => expect(words(text)).toEqual(wanted))

  it('finds words in writing without spaces', () => {
    expect(words('我喜欢读书').length).toBeGreaterThan(1)
    expect(words('我喜欢读书').join('')).toBe('我喜欢读书')
    expect(words('ภาษาไทย').length).toBeGreaterThan(1)
  })
  it('says where each one starts', () => {
    const text = '(one)  “two” 我喜欢 x'
    for (const { word, index } of wordsOf(text)) expect(text.startsWith(word, index)).toBe(true)
  })
})

describe('sentences', () => {
  it.each([
    ['Dr. Rao paid $3.50. He left.', 2],
    ['J. K. Rowling met Mr. Smith at 5 p.m. on Monday. It rained.', 2],
    ['See No. 5 and p. 12. The answer is no. We left.', 3],
    ['It was me and I. Then we went.', 2],
    ['Use e.g. this one. Or that!', 2],
    ['यह पहला है। यह दूसरा है।', 2],
    ['这是第一句。这是第二句。', 2],
    ['A heading\nThen a line. And one more', 3],
    ['We had not yet been able, as you will know,\nto agree on this. Then we did.', 2],
    ['apples\nbread\nmilk', 3],
    ['1. One\n2. Two', 2],
    [`How the city council changed its rules on parking downtown\nThe council met on Monday.`, 2],
    [`${'='.repeat(60)}\nthe first part`, 1],
    [`${'我喜欢读书也喜欢写字'.repeat(3)}\n因为很有意思。`, 1],
    ['...', 0],
    ['', 0],
  ])('%s', (text, count) => expect(sentences(text)).toHaveLength(count))
  it('loses nothing', () => {
    const text = 'Mr. A. Then B?  “C.” (D!)\r\nE'
    expect([...sentencesOf(text)].map((s) => s.sentence).join('')).toBe(text.replace('\r\n', ''))
  })
})

describe('countText', () => {
  it('counts as a reader would', () => {
    const made = countText('Café 👩‍👩‍👧 नमस्ते\r\n\r\nOne two.')
    expect(made).toMatchObject({ words: 4, sentences: 2, paragraphs: 2, lines: 3 })
    expect(countCharacters('e\u0301👩‍👩‍👧🇮🇳')).toBe(3)
    expect(countCharacters('a\r\nb')).toBe(3)
    expect(made.solid).toBe(4 + 1 + 4 - (countCharacters('नमस्ते') === 4 ? 0 : 1) + 7)
  })
  it('is all noughts for nothing', () => {
    expect(countText('')).toMatchObject({
      words: 0,
      characters: 0,
      solid: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 0,
      bytes: 0,
      readSeconds: 0,
    })
  })
  it('does not count the end of the last line as another line', () => {
    expect(countText('a\nb\n').lines).toBe(2)
    expect(countText('a\nb').paragraphs).toBe(2)
    expect(countText('a\nb\n\nc').paragraphs).toBe(2)
    expect(countText('a\r\nb\r\n\r\nc\r\nd').paragraphs).toBe(2)
  })
})

describe('limits', () => {
  it('counts for X by its published rules', () => {
    expect(countForX('hello')).toBe(5)
    expect(countForX('see https://example.com/a/very/long/address?with=things ok')).toBe(30)
    expect(countForX('日本')).toBe(4)
    expect(countForX('看https://example.com你好世界')).toBe(33)
    expect(countForX('See (https://example.com) now.')).toBe(34)
    expect(countForX('example.com and www.a.co.uk/x, not e.g. or a@b.com')).toBe(23 + 5 + 23 + 21)
    expect(countForX('a\r\nb')).toBe(3)
    expect(countForX('नमस्ते')).toBe(6)
    expect(countForX('👩‍👩‍👧')).toBe(2)
    expect(countForX('🇮🇳')).toBe(2)
    expect(countForX('é' /* two codes, one letter */)).toBe(1)
  })
  it('counts text messages', () => {
    expect(smsParts('a'.repeat(160))).toEqual({ parts: 1, used: 160, most: 160 })
    expect(smsParts('a'.repeat(161))).toEqual({ parts: 2, used: 161, most: 306 })
    expect(smsParts('€')).toMatchObject({ used: 2, most: 160 })
    expect(smsParts('न'.repeat(71))).toEqual({ parts: 2, used: 71, most: 134 })
    expect(smsParts('😀'.repeat(67))).toMatchObject({ parts: 3 })
    expect(smsParts('[a]')).toMatchObject({ used: 5 })
  })
})

describe('analyzeText', () => {
  const options = { skipCommon: true }
  it('finds the most used words and phrases', () => {
    const made = analyzeText('Green tea is good. Green tea is hot. The green tea!', options)
    expect(made.top[0]).toMatchObject({ text: 'green', count: 3 })
    expect(made.top.map((t) => t.text)).not.toContain('is')
    expect(made.phrases[0]).toMatchObject({ text: 'green tea', count: 3 })
  })
  it('finds a word written twice, with its line', () => {
    const made = analyzeText('One line.\nThis is the\nthe end. Is is.', options)
    expect(made.doubled.map((d) => [d.word, d.line])).toEqual([
      ['the', 3],
      ['is', 3],
    ])
    // grammar in Hindi, and fine across a full stop or in numbers
    expect(analyzeText('वह बार बार आया। He did. Did he? 5 5', options).doubled).toEqual([])
  })
  it('gives reading ease for English only', () => {
    const easy =
      'The cat sat on the mat. The dog ran to the man. We all had fun in the sun and then we went home to eat. It was a good day for us all.'
    const hard =
      'The implementation of comprehensive organisational restructuring necessitates considerable administrative deliberation, and in particular the evaluation of alternative methodologies that are available to the responsible international authorities.'
    expect(analyzeText(easy, options).reading!.ease).toBeGreaterThan(90)
    expect(analyzeText(`${hard} ${hard}`, options).reading!.ease).toBeLessThan(10)
    expect(analyzeText('यह एक वाक्य है। '.repeat(20), options).reading).toBeUndefined()
    expect(
      analyzeText('Der Hund ist im Haus und die Katze schläft. '.repeat(10), options).reading,
    ).toBeUndefined()
  })
  it('counts syllables', () => {
    const wanted = {
      cat: 1,
      table: 2,
      reading: 2,
      beautiful: 3,
      university: 5,
      made: 1,
      wanted: 2,
      the: 1,
    }
    for (const [word, n] of Object.entries(wanted))
      expect([word, syllables(word)]).toEqual([word, n])
  })
  it('manages an empty text', () => {
    expect(analyzeText('', options)).toMatchObject({
      words: 0,
      perSentence: 0,
      top: [],
      longest: '',
    })
  })
})
