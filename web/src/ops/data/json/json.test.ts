import { describe, expect, it } from 'vitest'
import { seeded } from '../random'
import { JsonError, parseJson, toPlain } from './parse'
import { printJson } from './print'

const again = (text: string, indent = 0) => printJson(parseJson(text).value, { indent })

function mistake(text: string): JsonError {
  try {
    parseJson(text)
  } catch (err) {
    if (err instanceof JsonError) return err
    throw err
  }
  throw new Error(`no mistake found in ${text}`)
}

describe('parseJson', () => {
  it('keeps numbers exactly as written', () => {
    const text = '[12345678901234567890,1.50,1e5,-0,0.1234567890123456789]'
    expect(again(text)).toBe(text)
  })

  it('keeps the order of keys, even ones that look like numbers', () => {
    expect(again('{"b":1,"10":2,"2":3,"a":4}')).toBe('{"b":1,"10":2,"2":3,"a":4}')
  })

  it('keeps repeated keys and says where they are', () => {
    const { value, repeats } = parseJson('{"a":1,\n "b":{"a":2},\n "a":3}')
    expect(repeats).toEqual([{ key: 'a', line: 3, column: 2 }])
    expect(printJson(value, { indent: 0 })).toBe('{"a":1,"b":{"a":2},"a":3}')
  })

  it.each([
    ['', 1, 1, 'no JSON'],
    ['{"a":1,}', 1, 7, 'Remove this comma'],
    ['[1,\n2,\n]', 2, 2, 'Remove this comma'],
    ['{"a":1\r\n "b":2}', 2, 2, ', or }'],
    ["{'a':1}", 1, 2, 'double quotes'],
    ['{a:1}', 1, 2, 'double quotes'],
    ['{"a" 1}', 1, 6, ': is missing'],
    ['{"a":undefined}', 1, 6, 'undefined is not a value'],
    ['[NaN]', 1, 2, 'NaN is not a value'],
    ['[01]', 1, 2, 'cannot start with 0'],
    ['[1.]', 1, 2, 'not a number'],
    ['[1] // done', 1, 5, 'comments'],
    ['"abc', 1, 1, 'never closed'],
    ['"a\nb"', 1, 1, 'before the line ends'],
    ['"a\tb"', 1, 3, 'escape'],
    ['"\\x"', 1, 2, 'not an escape'],
    ['"\\u12G4"', 1, 2, 'four hex'],
    ['[1,[2,3]', 1, 1, 'never closed with a ]'],
    ['{"a":1', 1, 1, 'never closed with a }'],
    ['{} {}', 1, 4, 'only one value'],
    ['[😀]', 1, 2, '😀 cannot start'],
  ])('places the mistake in %j', (text, line, column, words) => {
    const found = mistake(text)
    expect([found.line, found.column]).toEqual([line, column])
    expect(found.message).toContain(words)
  })

  it('turns away nesting that would overflow, with a reason', () => {
    expect(mistake('['.repeat(200_000)).message).toContain('1000 levels')
    expect(() => parseJson('['.repeat(900) + ']'.repeat(900))).not.toThrow()
  })

  it('treats __proto__ as a key like any other', () => {
    const plain = toPlain(parseJson('{"__proto__":{"x":1}}').value) as object
    expect(Object.keys(plain)).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(plain)).toBe(Object.prototype)
  })

  it('accepts, refuses and reads just what JSON.parse does, thousands of times', () => {
    const random = seeded(7)
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
    const space = () => pick(['', '', ' ', '\n', '\t', '\r\n'])
    const leaf = () =>
      pick([
        'null',
        'true',
        'false',
        '0',
        '-1.5e-3',
        '12.50',
        '""',
        '"a\\n\\"b"',
        '"\\u00e9"',
        '"न😀"',
        '"\\ud800"',
      ])
    const make = (depth: number): string => {
      const roll = random()
      if (depth > 4 || roll < 0.4) return leaf()
      const items = Array.from({ length: Math.floor(random() * 4) }, (_, i) =>
        roll < 0.7
          ? space() + make(depth + 1) + space()
          : `${space()}"k${i}"${space()}:${space()}${make(depth + 1)}`,
      )
      return roll < 0.7 ? `[${items.join(',')}]` : `{${items.join(',')}${space()}}`
    }

    let accepted = 0
    let refused = 0
    for (let run = 0; run < 20_000; run++) {
      let text = make(0)
      // half of them are then damaged by one character
      if (random() < 0.5) {
        const at = Math.floor(random() * (text.length + 1))
        text =
          text.slice(0, at) +
          pick(['', ',', '"', '}', ']', ':', '0', '.', '\\', 'x', '\u0001', '\u00a0']) +
          text.slice(at + pick([0, 1]))
      }
      let expected: unknown
      let fine = true
      try {
        expected = JSON.parse(text)
      } catch {
        fine = false
      }
      if (fine) {
        accepted++
        const { value } = parseJson(text)
        expect(toPlain(value), text).toEqual(expected)
        expect(JSON.parse(printJson(value, { indent: 2 })), text).toEqual(expected)
      } else {
        refused++
        expect(() => parseJson(text), text).toThrow(JsonError)
      }
    }
    expect(accepted).toBeGreaterThan(5000)
    expect(refused).toBeGreaterThan(3000)
  })
})

describe('printJson', () => {
  it('lays JSON out as JSON.stringify does', () => {
    const plain = { a: [1, 'x', [], {}, null], b: { c: true, d: '\u2028"' }, e: '' }
    const { value } = parseJson(JSON.stringify(plain))
    for (const indent of [0, 2, 4, '\t'] as const) {
      expect(printJson(value, { indent })).toBe(JSON.stringify(plain, null, indent))
    }
  })

  it('sorts keys at every level and leaves lists alone', () => {
    const { value } = parseJson('{"b":[3,1,{"z":1,"y":2}],"a":0,"B":1}')
    expect(printJson(value, { indent: 0, sortKeys: true })).toBe(
      '{"B":1,"a":0,"b":[3,1,{"y":2,"z":1}]}',
    )
  })
})
