import { describe, expect, it } from 'vitest'
import { seeded } from '../random'
import { escapeText, unescapeText } from './escape'
import { flattenJson, unflattenJson, type FlattenOptions } from './flatten'
import { JsonError, parseJson } from './parse'
import { printJson } from './print'

const json = (text: string) => parseJson(text).value
const base: FlattenOptions = { separator: '.', lists: 'spread' }
const flat = (text: string, options: Partial<FlattenOptions> = {}) =>
  printJson(flattenJson(json(text), { ...base, ...options }).value, { indent: 0 })
const nested = (text: string, separator = '.') =>
  printJson(unflattenJson(json(text), separator).value, { indent: 0 })

describe('flattenJson', () => {
  it('gives every value a key made of its steps', () => {
    const text = '{"a":{"b":1.50,"c":[true,{"d":null}]},"e":{},"f":[]}'
    expect(flat(text)).toBe('{"a.b":1.50,"a.c.0":true,"a.c.1.d":null,"e":{},"f":[]}')
    expect(flat(text, { separator: '/', lists: 'keep' })).toBe(
      '{"a/b":1.50,"a/c":[true,{"d":null}],"e":{},"f":[]}',
    )
  })

  it('goes record by record through a list of them', () => {
    expect(flat('[{"a":{"b":1}},{"a":{"c":2}}]')).toBe('[{"a.b":1},{"a.c":2}]')
  })

  it('warns when a key already holds the separator', () => {
    const said = (text: string, separator = '.') =>
      flattenJson(json(text), { ...base, separator }).notes.join()
    expect(said('{"a.b":1}')).toContain('cannot be turned back exactly')
    expect(said('{"m":{"0":"a","1":"b"}}')).toContain('cannot be turned back')
    expect(said('{"a_":{"b":1}}', '__')).toContain('cannot be turned back')
    expect(said('{"":{"a":1},"a":2}')).toBe('')
    expect(flat('{"":{"a":1},"a":2}')).toBe('{".a":1,"a":2}')
    expect(() => flattenJson(json('5'), base)).toThrow('nothing nested')
  })
})

describe('unflattenJson', () => {
  it('builds objects, and lists where the steps count from 0', () => {
    expect(nested('{"a.b":1,"a.c.1":"y","a.c.0":"x","n.1":2}')).toBe(
      '{"a":{"b":1,"c":["x","y"]},"n":{"1":2}}',
    )
  })

  it('refuses keys that cannot both be true', () => {
    expect(() => nested('{"a":1,"a.b":2}')).toThrow('"a" is both a value and the start of "a.b"')
    expect(() => nested('{"a.b":2,"a":1}')).toThrow('"a" is there twice')
    expect(() => nested('[1]')).toThrow('object of paths')
  })

  it('undoes flattening, thousands of times', () => {
    const random = seeded(17)
    const make = (depth: number): unknown => {
      const roll = random()
      if (depth > 3 || roll < 0.35)
        return ['x', 1.5, null, true, '', {}, []][Math.floor(random() * 7)]
      const items = Array.from({ length: 1 + Math.floor(random() * 3) }, () => make(depth + 1))
      // a key of 0 alone would be taken for a list, as it says on the page
      return roll < 0.6 ? items : Object.fromEntries(items.map((item, i) => [`k${i}_é`, item]))
    }
    for (let run = 0; run < 3000; run++) {
      const text = JSON.stringify({ root: make(0) })
      expect(nested(flat(text)), text).toBe(text)
    }
  })
})

describe('escaping', () => {
  it('writes text as a JSON string, with codes when asked', () => {
    expect(escapeText('a"b\\c\n\té😀', { quotes: true, ascii: false })).toBe(
      '"a\\"b\\\\c\\n\\té😀"',
    )
    expect(escapeText('é😀', { quotes: false, ascii: true })).toBe('\\u00e9\\ud83d\\ude00')
  })

  it('reads it back with or without quotes, and what has been through a log', () => {
    expect(unescapeText('"a\\"b\\u00e9\\n"')).toBe('a"bé\n')
    expect(unescapeText(' "x" ')).toBe('x')
    expect(unescapeText('say \\"hi\\"\nnow')).toBe('say "hi"\nnow')
    // this quote belongs to the text: a backslash stands before it
    expect(unescapeText('"a\\"')).toBe('"a"')
  })

  it('takes quotes off only when they are around all of it', () => {
    expect(unescapeText('"yes" or "no"')).toBe('"yes" or "no"')
    expect(unescapeText('"C:\\\\"')).toBe('C:\\')
  })

  it('gives the place of an escape it does not know', () => {
    const problem = (text: string) => {
      try {
        unescapeText(text)
      } catch (err) {
        if (err instanceof JsonError) return [err.line, err.column, err.problem]
      }
    }
    expect(problem('ok\n"a\\q"')).toEqual([2, 3, '\\q is not an escape JSON knows'])
    expect(problem('"\\u12"')?.slice(0, 2)).toEqual([1, 2])
    expect(problem('a\\')?.[2]).toContain('middle of an escape')
  })

  it('comes back the same whatever is in the text', () => {
    const random = seeded(3)
    const bits = [
      'a',
      '"',
      '\\',
      '\n',
      '\r',
      '\t',
      'é',
      '😀',
      '\u2028',
      '\u0001',
      'n',
      'u00e9',
      ' ',
      '/',
    ]
    for (let run = 0; run < 5000; run++) {
      const text = Array.from(
        { length: Math.floor(random() * 8) },
        () => bits[Math.floor(random() * bits.length)],
      ).join('')
      for (const ascii of [true, false]) {
        const made = escapeText(text, { quotes: true, ascii })
        expect(JSON.parse(made)).toBe(text)
        expect(unescapeText(made)).toBe(text)
      }
    }
  })
})
