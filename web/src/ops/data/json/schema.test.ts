import { describe, expect, it } from 'vitest'
import { runData } from '../run'
import { parseJson } from './parse'
import { printJson } from './print'
import { checkSchema, makeSchema, plainPattern, schemaScore } from './schema'

const json = (text: string) => parseJson(text).value
const check = (data: string, schema: string) =>
  checkSchema(json(data), json(schema)).map(({ path, problem }) => `${path}: ${problem}`)

const PERSON =
  '{"type":"object","required":["id","full name"],"properties":{"id":{"type":"integer"},"full name":{"type":"string","minLength":2},"tags":{"type":"array","items":{"type":"string"}},"mail":{"type":"string","format":"email"}},"additionalProperties":false}'

describe('checkSchema', () => {
  it('finds nothing wrong with data that fits', () => {
    expect(check('{"id":1,"full name":"Asha","tags":["a"],"mail":"a@x.com"}', PERSON)).toEqual([])
  })

  it('gives the path to each problem, and only the problem itself', () => {
    const found = check('{"id":"1","full name":"A","tags":["a",2],"mail":"no","x":1}', PERSON)
    expect(found.map((line) => line.split(': ')[0])).toEqual(
      expect.arrayContaining(['id', '["full name"]', 'tags[1]', 'mail']),
    )
    expect(found.join('\n')).toContain('This is string, and integer is expected.')
    expect(found.some((line) => /does not match schema/.test(line))).toBe(false)
  })

  it('names what is missing', () => {
    expect(check('{"id":1}', PERSON)).toEqual(['(everything): The key "full name" is missing.'])
  })

  it('follows references inside the schema, and explains one that leads outside', () => {
    const inside = '{"$defs":{"n":{"type":"number"}},"items":{"$ref":"#/$defs/n"}}'
    expect(check('[1,"x"]', inside)).toHaveLength(1)
    expect(() => check('1', '{"$ref":"https://example.com/a.json"}')).toThrow('not fetched')
  })

  it('goes by the draft the schema names', () => {
    const rule = (draft: string) =>
      `{"$schema":"${draft}","type":"number","maximum":5,"exclusiveMaximum":true}`
    expect(check('5', rule('http://json-schema.org/draft-04/schema#'))).toHaveLength(1)
  })

  it('turns away what is no schema', () => {
    expect(() => check('1', '[1]')).toThrow('A schema is an object')
    expect(check('1', 'false').length).toBeGreaterThan(0)
  })
})

describe('makeSchema', () => {
  const make = (text: string, strict = false) =>
    printJson(makeSchema(json(text), { strict }), { indent: 0 })

  it('notes what is always there, whole numbers, formats and nulls', () => {
    expect(
      make('[{"id":1,"d":"2026-01-05","n":1.5},{"id":2,"d":"2026-01-06","n":null,"x":"a"}]'),
    ).toBe(
      '{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"array","items":{"type":"object","properties":{"id":{"type":"integer"},"d":{"type":"string","format":"date"},"n":{"type":["number","null"]},"x":{"type":"string"}},"required":["id","d","n"]}}',
    )
  })

  it('claims a format only when every text has it', () => {
    expect(make('["a@x.com","b"]')).not.toContain('format')
    expect(make('["a@x.com","b@y.org"]')).toContain('"format":"email"')
  })

  it('makes a schema its own sample fits, strict or not', () => {
    const samples = [
      '5',
      'null',
      '{}',
      '[]',
      '[1,"a",null,{"k":[]},[true]]',
      '{"a":{"b":[{"c":1},{"c":1.5,"d":"2026-01-05T10:00:00Z"}]},"e":"https://x.org/a"}',
      '{"__proto__":1,"constructor":{"x":"y"}}',
    ]
    for (const sample of samples) {
      for (const strict of [true, false]) {
        const schema = makeSchema(json(sample), { strict })
        expect(checkSchema(json(sample), schema), sample).toEqual([])
      }
    }
    const strict = makeSchema(json('{"a":1}'), { strict: true })
    expect(checkSchema(json('{"a":1,"b":2}'), strict)).toHaveLength(1)
  })
})

describe('the two files of a check', () => {
  it('are told apart, whichever comes first', async () => {
    expect(schemaScore(json(PERSON))).toBeGreaterThan(5)
    expect(schemaScore(json('{"type":"cat","name":"x"}'))).toBe(0)
    const data = new File(['{"id":1}'], 'data.json')
    const schema = new File([PERSON], 'person.json')
    for (const files of [
      [data, schema],
      [schema, data],
    ]) {
      const made = await runData('schemaPreview', { files })
      expect(made).toMatchObject({ total: 1, data: 'data.json', schema: 'person.json' })
    }
  })
})

describe('what testing by hand turned up', () => {
  const which = async (first: string, second: string) => {
    const files = [new File([first], 'a.json'), new File([second], 'b.json')]
    return (await runData('schemaPreview', { files })).schemaAt
  }

  it('finds the schema among awkward pairs, and can be told', async () => {
    expect(await which('{"type":"object","required":["id"]}', '{"name":"x"}')).toBe(0)
    expect(await which('{"$ref":"#/$defs/a","$defs":{"a":{"type":"string"}}}', '{"a":1}')).toBe(0)
    expect(await which('{"oneOf":[{"type":"string"},{"type":"null"}]}', '"x"')).toBe(0)
    const feature = '{"type":"Feature","properties":{"name":"x"},"geometry":null}'
    const its = '{"type":"object","properties":{"type":{"const":"Feature"}}}'
    expect([await which(feature, its), await which(its, feature)]).toEqual([1, 0])
    const files = [new File(['{"type":"object"}'], 'a.json'), new File(['{}'], 'b.json')]
    expect((await runData('schemaPreview', { files, schemaAt: 1 })).data).toBe('a.json')
  })

  it('reads patterns written for other languages', () => {
    expect(check('"555-1234"', '{"pattern":"^\\\\d{3}\\\\-\\\\d{4}$"}')).toEqual([])
    expect(plainPattern('^\\@[\\w\\-\\@]+\\.$')).toBe('^@[\\w\\-@]+\\.$')
  })

  it('uses plain words, once for a choice', () => {
    expect(check('{"a":1}', '{"additionalProperties":false}')).toEqual([
      'a: The schema does not allow this here.',
    ])
    expect(check('0', '{"exclusiveMinimum":0}')).toEqual(['(everything): 0 is not more than 0.'])
    expect(check('5', '{"oneOf":[{"type":"string"},{"type":"null"}]}')).toHaveLength(1)
    expect(() => check('1', '{"type":"strng"}')).toThrow('"strng" is not a type')
    expect(() => check('1', '{"$schema":"http://json-schema.org/draft-03/schema#"}')).toThrow(
      'older draft',
    )
  })

  it('says when numbers are too long to compare', async () => {
    const files = [
      new File(['12345678901234567891'], 'a.json'),
      new File(['{"type":"integer"}'], 'b.json'),
    ]
    expect((await runData('schemaPreview', { files })).notes[0]).toContain('16 digits')
  })

  it('claims no format its own check would refuse', () => {
    for (const text of ['"2025-02-29"', '"https://x.y/{id}"', '"josé@x.com"', '"2026-13-01"']) {
      expect(checkSchema(json(text), makeSchema(json(text), { strict: true })), text).toEqual([])
    }
  })
})
