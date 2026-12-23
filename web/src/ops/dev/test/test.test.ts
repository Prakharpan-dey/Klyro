import { describe, expect, it } from 'vitest'
import { parseJson } from '../../data/json/parse'
import { printJson } from '../../data/json/print'
import { diffText } from './diff'
import { findBytes, readOffset, searchBytes, valuesAt } from './hex'
import { parsePath, runPath } from './jsonPath'
import { READY_PATTERNS, testRegex } from './regex'

describe('JSONPath', () => {
  // the example of RFC 9535, section 1.5
  const store = `{"store":{"book":[
    {"category":"reference","author":"Nigel Rees","title":"Sayings","price":8.95},
    {"category":"fiction","author":"Evelyn Waugh","title":"Sword","price":12.99},
    {"category":"fiction","author":"Herman Melville","title":"Moby","isbn":"0-553","price":8.99},
    {"category":"fiction","author":"J. R. R. Tolkien","title":"Lord","isbn":"0-395","price":22.99}],
    "bicycle":{"color":"red","price":399}}}`
  const find = (path: string, json = store) =>
    runPath(parseJson(json).value, parsePath(path)).map(({ value }) =>
      printJson(value, { indent: 0 }),
    )

  it.each([
    ['$.store.book[*].author', 4],
    ['$..author', 4],
    ['$.store.*', 2],
    ['$.store..price', 5],
    ['$..book[2]', 1],
    ['$..book[-1]', 1],
    ['$..book[0,1]', 2],
    ['$..book[:2]', 2],
    ['$..book[?@.isbn]', 2],
    ['$..book[?@.price<10]', 2],
    ['$..*', 27],
    ['$..book[?@.price > 9 && @.category == "fiction" || !@.isbn]', 3],
    ["$..book[?search(@.author, 'e+l')]", 3],
    ['$..book[?length(@.title) == 4]', 2],
    ['$[?count(@.*) == 2]', 1],
  ])('%s finds %i', (path, count) => expect(find(path)).toHaveLength(count))

  it('keeps long numbers and tells close ones apart', () => {
    const json = '[{"n":12345678901234567890},{"n":12345678901234567891}]'
    expect(find('$[?@.n == 12345678901234567891].n', json)).toEqual(['12345678901234567891'])
  })

  it('names every place in the standard spelling', () => {
    const value = parseJson('{"a b":[{"it\'s":1}]}').value
    expect(runPath(value, parsePath('$..*')).map(({ path }) => path)).toEqual([
      "$['a b']",
      "$['a b'][0]",
      "$['a b'][0]['it\\'s']",
    ])
  })

  it.each([
    ['store', 'starts with $'],
    ['$.', 'A name is missing at the end'],
    ['$[a]', 'needs quotes'],
    ["$['a]", 'never closed'],
    ['$[?@.a = 1]', 'Use == to compare'],
    ['$[?@.a[*] == 1]', 'can find several'],
    ['$[?nope(@)]', 'nope() is not a function'],
    ['$ ', 'space at the end'],
  ])('explains what is wrong with %s', (path, message) =>
    expect(() => parsePath(path)).toThrow(message),
  )
})

describe('regex', () => {
  const run = (pattern: string, flags: string, text: string, replace?: string) =>
    testRegex({ pattern, flags, text, replace })

  it('lists matches with their groups', () => {
    const { total, matches } = run('(?<y>\\d+)-(x)?', 'g', '12- 3-x')
    expect(total).toBe(2)
    expect(matches[0]).toEqual({
      start: 0,
      end: 3,
      text: '12-',
      groups: [
        { name: '1', text: '12' },
        { name: '2', text: undefined },
        { name: 'y', text: '12' },
      ],
    })
  })

  it('stops at the first without g, and gets past empty matches', () => {
    expect(run('a', '', 'aaa').total).toBe(1)
    expect(run('x*', 'g', 'ab').total).toBe(3)
  })

  it('replaces, with \\n as a new line', () => {
    expect(run('(\\w)-', 'g', 'a-b-', '$1\\n').replaced).toBe('a\nb\n')
  })

  it('explains a broken pattern', () => {
    expect(() => run('(', 'g', '')).toThrow('The pattern has a mistake: unterminated group')
  })

  it('has ready patterns that match their own example', () => {
    const counts = READY_PATTERNS.map(({ name, pattern, flags, sample }) => [
      name,
      run(pattern, flags, sample).total,
    ])
    expect(Object.fromEntries(counts)).toEqual({
      'Email address': 2,
      'Web address': 2,
      'Date, 2026-12-31': 2,
      'Time, 24 hours': 2,
      'IPv4 address': 2,
      'Hex colour': 3,
      UUID: 1,
      'Number, with commas or decimals': 3,
      Hashtag: 2,
      'Same word twice': 2,
      'Spaces at the end of a line': 2,
      'HTML tag': 5,
    })
  })
})

describe('comparing text', () => {
  const plain = { ignoreSpaces: false, ignoreCase: false }

  it('marks the words that changed', () => {
    const { rows, changed } = diffText('the old cat\nsame', 'the new cat\nsame', plain)
    expect(changed).toBe(1)
    expect(rows[0].left?.parts).toEqual([
      { text: 'the ', changed: false },
      { text: 'old', changed: true },
      { text: ' cat', changed: false },
    ])
  })

  it('writes a patch git can read', () => {
    expect(diffText('a\nb\nc\n', 'a\nB\nc', plain, ['x', 'y']).patch).toBe(
      '--- x\n+++ y\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n',
    )
  })

  it('ignores what it is told to', () => {
    const { added, removed, changed } = diffText('A  b', 'a b', {
      ignoreSpaces: true,
      ignoreCase: true,
    })
    expect([added, removed, changed]).toEqual([0, 0, 0])
  })

  it('says when only the ends of lines differ', () => {
    expect(diffText('a\nb', 'a\r\nb', plain).note).toBe(
      'Every line is the same, but the first uses Unix line endings and the second Windows ones.',
    )
    expect(diffText('a\nb', 'a\nb\n', plain).note).toContain('ends with a line break')
  })

  it('stays exact and quick in long texts', () => {
    const lines = Array.from({ length: 20_000 }, (_, i) => `row ${i}`)
    const other = lines.map((line, i) => (i % 1000 ? line : `${line}!`))
    expect(diffText(lines.join('\n'), other.join('\n'), plain).changed).toBe(20)
  })
})

describe('hex', () => {
  it('finds bytes across the pieces a file is read in', async () => {
    const data = new Uint8Array(4 * 1024 * 1024 + 10)
    data.set([1, 2, 3], 4 * 1024 * 1024 - 1)
    const file = new Blob([data])
    expect(await findBytes(file, Uint8Array.of(1, 2, 3), 0)).toBe(4 * 1024 * 1024 - 1)
    expect(await findBytes(file, Uint8Array.of(1, 2, 3), 4 * 1024 * 1024)).toBe(-1)
    expect(await findBytes(new Blob(['aab']), searchBytes('ab', 'text'), 0)).toBe(1)
  })

  it('reads numbers both ways round', () => {
    const values = (little: boolean) =>
      Object.fromEntries(
        valuesAt(Uint8Array.of(1, 0, 0, 255), little).map(({ name, value }) => [name, value]),
      )
    expect(values(true)).toMatchObject({ '16-bit': '1', '32-bit': '4278190081' })
    expect(values(false)).toMatchObject({ '16-bit': '256', '32-bit, signed': '16777471' })
    expect(values(true)['64-bit']).toBeUndefined()
  })

  it('reads places in decimal and hex', () => {
    expect([readOffset('1024'), readOffset('0x400'), readOffset('400h')]).toEqual([
      1024, 1024, 1024,
    ])
    expect(() => readOffset('abc')).toThrow('Type a place')
  })
})
