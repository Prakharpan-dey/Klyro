import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse'
import { printJson } from '../json/print'
import { seeded } from '../random'
import { jsonToYaml, yamlToJson } from './yaml'

const toJson = (text: string) => printJson(yamlToJson(text).value, { indent: 0 })
const toYaml = (json: string) => jsonToYaml(parseJson(json).value, 2).value

describe('yamlToJson', () => {
  it('keeps numbers as written, and long ones whole', () => {
    expect(toJson('[12345678901234567890, 1.50, 1e3, -0]')).toBe(
      '[12345678901234567890,1.50,1e3,-0]',
    )
  })

  it('writes numbers JSON cannot spell in a way it can', () => {
    expect(toJson('[0x1F, +5, 007, .5]')).toBe('[31,5,7,0.5]')
    const { notes } = yamlToJson('[.inf, .nan]')
    expect(toJson('[.inf, .nan]')).toBe('[".inf",".nan"]')
    expect(notes[0]).toContain('2 values')
  })

  it('leaves dates, yes and quoted numbers as text', () => {
    expect(toJson('{a: 2026-12-22, b: yes, c: "007", d: ~, e: true}')).toBe(
      '{"a":"2026-12-22","b":"yes","c":"007","d":null,"e":true}',
    )
  })

  it('fills in anchors and merge keys, own keys first', () => {
    const text = 'base: &b {x: 1, y: 2}\none:\n  <<: *b\n  y: 3\ntwo: *b\n'
    expect(toJson(text)).toBe('{"base":{"x":1,"y":2},"one":{"y":3,"x":1},"two":{"x":1,"y":2}}')
  })

  it('makes a list of several documents and says so', () => {
    expect(toJson('a: 1\n---\nb: 2\n')).toBe('[{"a":1},{"b":2}]')
    expect(yamlToJson('a: 1\n---\nb: 2\n').notes[0]).toContain('2 documents')
  })

  it('takes a name that is used again for its latest meaning', () => {
    expect(toJson('[&a 1, *a, &a 2, *a]')).toBe('[1,1,2,2]')
  })

  it('gives the place of a mistake', () => {
    expect(() => yamlToJson('a: 1\nb: [1, 2\n')).toThrow(/line \d+, column \d+/)
    expect(() => yamlToJson('a: 1\na: 2\n')).toThrow('unique (line 2, column 1)')
  })

  it('stops at a file built to explode', () => {
    let text = 'a0: &a0 [x, x, x, x, x, x, x, x, x, x]\n'
    for (let i = 1; i < 10; i++)
      text += `a${i}: &a${i} [${Array(10)
        .fill(`*a${i - 1}`)
        .join(', ')}]\n`
    expect(() => yamlToJson(text)).toThrow('too many values')
  })

  it('stops at a block that holds itself', () => {
    expect(() => yamlToJson('a: &a [1, *a]\n')).toThrow('*a is used inside itself')
  })
})

describe('jsonToYaml', () => {
  it('writes numbers as they were and quotes words older readers take for others', () => {
    expect(
      toYaml('{"id":12345678901234567890,"p":1.50,"no":"no","z":"007","t":"true","n":null}'),
    ).toBe('id: 12345678901234567890\np: 1.50\n"no": "no"\nz: "007"\nt: "true"\n"n": null\n')
  })

  it('writes ordinary text over several lines as a block', () => {
    expect(toYaml('{"s":"one\\n  two\\n\\nthree\\n"}')).toBe('s: |\n  one\n    two\n\n  three\n')
  })

  it('quotes what older readers would trip over', () => {
    expect(toYaml('{"<<":"=","a":1}')).toBe('"<<": "="\na: 1\n')
    expect(toYaml('"a\\nb"')).toBe('"a\\nb"\n')
  })

  it('says when a repeated key could not be kept', () => {
    const { value, notes } = jsonToYaml(parseJson('{"a":1,"a":2}').value, 2)
    expect(value).toBe('a: 2\n')
    expect(notes[0]).toContain('1 key was repeated')
  })

  it('comes back the same, thousands of times', () => {
    const random = seeded(21)
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
    const bits = [
      'a',
      ' ',
      '\n',
      ':',
      '#',
      '- ',
      '"',
      "'",
      '\\',
      'é',
      '😀',
      '1',
      '.',
      '{',
      '*',
      '&',
      '\t',
      '|',
      '>',
      '%',
      '@',
      'null',
      '\u0007',
      '\u2028',
      '\r',
    ]
    const text = () =>
      JSON.stringify(Array.from({ length: Math.floor(random() * 5) }, () => pick(bits)).join(''))
    const make = (depth: number): string => {
      const roll = random()
      if (depth > 3 || roll < 0.5)
        return pick([text(), text(), '1.50', '-3', '1e5', 'true', 'null', '12345678901234567890'])
      const n = Math.floor(random() * 4)
      if (roll < 0.75) return `[${Array.from({ length: n }, () => make(depth + 1)).join(',')}]`
      return `{${Array.from({ length: n }, (_, i) => `${JSON.stringify(i + JSON.parse(text()))}:${make(depth + 1)}`).join(',')}}`
    }
    for (let run = 0; run < 3000; run++) {
      const json = printJson(parseJson(make(0)).value, { indent: 0 })
      expect(toJson(toYaml(json)), json).toBe(json)
    }
  })
})
