import { describe, expect, it } from 'vitest'
import { inPlainLines, readLines, sameEnding, writeLines } from '../lineText'
import { compareLists } from './compare'
import { dedupeLines, type DedupeLinesOptions } from './dedupe'
import { joinLines, splitItems, type JoinOptions } from './join'
import { numberLines, type NumberOptions } from './number'
import { numberInLine, sortLines, type SortOptions } from './sort'

describe('lines of a text', () => {
  it.each(['', 'a', 'a\n', 'a\r\nb', 'a\r\nb\r\n', 'a\rb', '\n', '\n\n', ' \r\n'])(
    'come back as %j',
    (text) => {
      const read = readLines(text)
      expect(writeLines(read.lines, read)).toBe(text)
      expect(read.mixed).toBe(false)
    },
  )
  it('notices mixed ends', () => expect(readLines('a\r\nb\nc').mixed).toBe(true))
  it('hides Windows ends from work that thinks in \\n', () => {
    expect(inPlainLines('a\r\nb', (t) => t.replace('\n', '\n\n'))).toBe('a\r\n\r\nb')
    expect(inPlainLines('a\r\nb\n', (t) => t)).toBe('a\r\nb\n')
  })
  it('keeps the kind of a file', () => {
    expect(sameEnding({ name: 'a.csv' }, '-x')).toBe('-x.csv')
    expect(sameEnding({ name: 'notes' }, '-x')).toBe('-x.txt')
  })
})

const sort = (lines: string[], given: Partial<SortOptions>) =>
  sortLines(lines, {
    by: 'letters',
    backwards: false,
    codes: false,
    heading: false,
    seed: 1,
    dayFirst: true,
    ...given,
  })

describe('sortLines', () => {
  it('sorts as people do, and as programs do', () => {
    expect(sort(['file10', 'File2', 'éa', 'eb', 'file2'], {}).lines).toEqual([
      'éa',
      'eb',
      'file2',
      'File2',
      'file10',
    ])
    expect(sort(['b', 'B', 'a', 'é'], { codes: true }).lines).toEqual(['B', 'a', 'b', 'é'])
  })
  it('sorts by number, with the rest at the end both ways', () => {
    const lines = ['cost 1,250.50', 'none', 'cost -3', '₹12,50,000', '7']
    expect(sort(lines, { by: 'number' })).toEqual({
      lines: ['cost -3', '7', 'cost 1,250.50', '₹12,50,000', 'none'],
      without: 1,
    })
    expect(sort(lines, { by: 'number', backwards: true }).lines.at(-1)).toBe('none')
  })
  it('sorts by date however it is written', () => {
    const lines = ['3 Mar 2025 c', '2024-12-31 a', 'January 5, 2025 b', '04/03/2025 d', 'x']
    expect(sort(lines, { by: 'date' }).lines.map((l) => l.at(-1))).toEqual([
      'a',
      'b',
      'c',
      'd',
      'x',
    ])
    expect(sort(['04/03/2025', '01/04/2025'], { by: 'date', dayFirst: false }).lines).toEqual([
      '01/04/2025',
      '04/03/2025',
    ])
  })
  it('sorts by length, turns round and shuffles', () => {
    expect(sort(['aaa', '👩‍👩‍👧', 'bb'], { by: 'length' }).lines).toEqual(['👩‍👩‍👧', 'bb', 'aaa'])
    expect(sort(['h', '1', '2'], { by: 'flip', heading: true }).lines).toEqual(['h', '2', '1'])
    const many = Array.from({ length: 50 }, (_, i) => String(i))
    const made = sort(many, { by: 'shuffle', seed: 5 }).lines
    expect(made).not.toEqual(many)
    expect(made.toSorted((a, b) => Number(a) - Number(b))).toEqual(many)
    expect(sort(many, { by: 'shuffle', seed: 5 }).lines).toEqual(made)
  })
  it.each([
    ['-5 deg', -5],
    ['item-5', 5],
    ['v1.5', 1.5],
    ['.5', 0.5],
    ['no', undefined],
    ['$-4', -4],
    ['−2', -2],
  ])('number in %s', (line, n) => expect(numberInLine(line)).toBe(n))
})

const dedupe = (lines: string[], given: Partial<DedupeLinesOptions> = {}) =>
  dedupeLines(lines, {
    keep: 'first',
    show: 'once',
    ignoreCase: false,
    ignoreSpaces: false,
    counts: false,
    blanks: false,
    ...given,
  })

describe('dedupeLines', () => {
  const lines = ['a', 'b', 'A', 'a', '', 'c ', 'c', '', 'a']
  it('keeps the first or the last', () => {
    expect(dedupe(lines)).toEqual({
      lines: ['a', 'b', 'A', '', 'c ', 'c', ''],
      removed: 2,
      repeated: 1,
    })
    expect(dedupe(lines, { keep: 'last', ignoreCase: true, ignoreSpaces: true }).lines).toEqual([
      'b',
      '',
      'c',
      '',
      'a',
    ])
    expect(dedupe(lines, { blanks: true }).lines).toEqual(['a', 'b', 'A', '', 'c ', 'c'])
  })
  it('shows only repeats, or only single ones, with counts', () => {
    expect(dedupe(lines, { show: 'repeated', counts: true }).lines).toEqual(['3\ta'])
    expect(dedupe(lines, { show: 'single' }).lines).toEqual(['b', 'A', 'c ', 'c'])
  })
  it('knows an accent written in two parts', () => {
    expect(dedupe(['é', 'e\u0301']).lines).toHaveLength(1)
  })
})

const number = (lines: string[], given: Partial<NumberOptions>) =>
  numberLines(lines, {
    back: false,
    numbers: true,
    start: 1,
    step: 1,
    pad: false,
    between: '. ',
    before: '',
    after: '',
    skipBlank: true,
    ...given,
  })

describe('numberLines', () => {
  it('numbers, marks and takes both away again', () => {
    const lines = ['a', '', 'b', '  c']
    expect(number(lines, {})).toEqual(['1. a', '', '2. b', '3.   c'])
    expect(
      number(lines, { start: 8, step: 2, pad: true, skipBlank: false, between: ': ' }),
    ).toEqual(['08: a', '10: ', '12: b', '14:   c'])
    const marks = { before: '<li>', after: '</li>' }
    const made = number(['x', 'y'], marks)
    expect(made).toEqual(['<li>1. x</li>', '<li>2. y</li>'])
    expect(number(made, { ...marks, back: true })).toEqual(['x', 'y'])
  })
  it('knows the ways people number', () => {
    const lines = ['1. a', '2) b', '(3) c', '[4] d', 'a. e', 'iv) f', '5: g', '1.2.3 j', '  8. k']
    expect(number(lines, { back: true })).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'j', '  k'])
  })
  it('leaves lines that only start like a number', () => {
    const lines = ['3D glasses', '10th place', 'I. am', '2026-12-23', 'e.g. this', '']
    expect(number(lines, { back: true })).toEqual([
      '3D glasses',
      '10th place',
      'I. am',
      '2026-12-23',
      'e.g. this',
      '',
    ])
  })
})

const plain: JoinOptions = {
  back: false,
  separator: ', ',
  quote: '',
  open: '',
  close: '',
  tidy: true,
}

describe('join and split', () => {
  it('makes a list for SQL and takes it apart again', () => {
    const sql = { ...plain, quote: "'", open: '(', close: ')' } as const
    const lines = ["O'Brien", ' b, c ', '', 'd']
    const made = joinLines(lines, sql)
    expect(made).toBe("('O''Brien', 'b, c', 'd')")
    expect(splitItems(made, { ...sql, back: true })).toEqual(["O'Brien", 'b, c', 'd'])
  })
  it('puts a few on each line', () => {
    expect(joinLines(['1', '2', '3'], { ...plain, each: 2 })).toBe('1, 2,\n3')
  })
  it('splits at signs, spaces and line ends', () => {
    expect(splitItems('a,b , c\nd,,', plain)).toEqual(['a', 'b', 'c', 'd'])
    expect(splitItems('a,,b', { ...plain, tidy: false })).toEqual(['a', '', 'b'])
    expect(splitItems('a  b c', { ...plain, separator: ' ' })).toEqual(['a', 'b', 'c'])
    expect(splitItems('Sandra and Andy and Bo', { ...plain, separator: ' and ' })).toEqual([
      'Sandra',
      'Andy',
      'Bo',
    ])
    expect(splitItems('a\tb', { ...plain, separator: '\t' })).toEqual(['a', 'b'])
    expect(splitItems('"a ""x""", " b "', { ...plain, quote: '"' })).toEqual(['a "x"', ' b '])
  })
})

describe('compareLists', () => {
  it('sorts out who is where', () => {
    const made = compareLists('Asha\nben\nben\n\nCara ', 'BEN\nDev\r\ncara', {
      ignoreCase: true,
      sort: false,
    })
    expect(made).toEqual({
      onlyFirst: ['Asha'],
      onlySecond: ['Dev'],
      both: ['ben', 'Cara'],
      all: ['Asha', 'ben', 'Cara', 'Dev'],
      first: { items: 4, repeats: 1 },
      second: { items: 3, repeats: 0 },
    })
    expect(compareLists('a', 'A', { ignoreCase: false, sort: true }).both).toEqual([])
  })
})
