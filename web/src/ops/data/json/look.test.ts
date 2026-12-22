import { describe, expect, it } from 'vitest'
import { seeded } from '../random'
import { runData } from '../run'
import { changeRows, compareJson, plainNumber, type JsonCompareOptions } from './compare'
import { parseJson } from './parse'
import { branches, pathOf, searchJson, valueAt } from './tree'

const json = (text: string) => parseJson(text).value

describe('looking around in JSON', () => {
  const root = json('{"a b":[1.50,"x",{"id":7}],"n":null,"n":{},"items":[[],"é\\n"]}')

  it('lists what is inside, repeated keys and all', () => {
    expect(branches(root, [], 0, 10)).toEqual([
      { at: [0], label: 'a b', kind: 'list', size: 3, text: '' },
      { at: [1], label: 'n', kind: 'null', size: 0, text: 'null' },
      { at: [2], label: 'n', kind: 'object', size: 0, text: '' },
      { at: [3], label: 'items', kind: 'list', size: 2, text: '' },
    ])
    expect(branches(root, [0], 0, 2).map((b) => b.text)).toEqual(['1.50', '"x"'])
    expect(branches(root, [0], 2, 5).map((b) => b.label)).toEqual(['2'])
    expect(branches(root, [3], 1, 1)[0].text).toBe('"é\\n"')
  })

  it('writes the path as code would', () => {
    expect(pathOf(root, [0, 2, 0])).toBe('["a b"][2].id')
    expect(pathOf(root, [3, 0])).toBe('items[0]')
    expect(pathOf(root, [])).toBe('')
    expect(valueAt(root, [0, 1])).toBe('x')
    expect(() => valueAt(root, [9])).toThrow('nothing at that place')
  })

  it('finds keys and values, and counts past what it lists', () => {
    expect(searchJson(root, 'ID', 10).hits.map((h) => h.path)).toEqual(['["a b"][2].id'])
    expect(searchJson(root, '1.5', 10).hits.map((h) => h.path)).toEqual(['["a b"][0]'])
    const many = json(`[${Array.from({ length: 500 }, () => '"yes"').join()}]`)
    const found = searchJson(many, 'yes', 100)
    expect([found.hits.length, found.total]).toEqual([100, 500])
  })
})

describe('plainNumber', () => {
  it('is the same for the same number, and only then', () => {
    for (const same of [
      ['1', '1.0', '1e0', '10e-1'],
      ['0', '-0', '0.00', '0e9'],
      ['1500', '1.5e3', '15E+2'],
    ]) {
      expect(new Set(same.map(plainNumber)).size, same.join()).toBe(1)
    }
    // these two are one number to JavaScript
    expect(plainNumber('12345678901234567890')).not.toBe(plainNumber('12345678901234567891'))
    expect(plainNumber('-1')).not.toBe(plainNumber('1'))
  })
})

describe('compareJson', () => {
  const rows = (a: string, b: string, lists: JsonCompareOptions['lists'] = 'match') =>
    changeRows(compareJson(json(a), json(b), { lists }))

  it('ignores the order of keys and how a number is spelt', () => {
    expect(rows('{"a":1.0,"b":{"c":[]}}', '{"b":{"c":[]},"a":1}')).toEqual([])
  })

  it('gives the path to each difference', () => {
    expect(rows('{"a":{"x":1,"y":"1"},"old":[1]}', '{"a":{"x":2,"y":1},"n w":null}')).toEqual([
      ['changed', 'a.x', '1', '2'],
      ['changed', 'a.y', '"1"', '1'],
      ['removed', 'old', '[1]', ''],
      ['added', '["n w"]', '', 'null'],
    ])
    expect(rows('1', '[1]')).toEqual([['changed', '(everything)', '1', '[1]']])
  })

  it('pairs list items by id, wherever they are', () => {
    const a = '[{"id":1,"v":"a"},{"id":2,"v":"b"},{"id":3,"v":"c"}]'
    const b = '[{"id":3,"v":"c"},{"id":1,"v":"A"},{"id":4,"v":"d"}]'
    expect(rows(a, b)).toEqual([
      ['changed', '[id=1].v', '"a"', '"A"'],
      ['removed', '[id=2]', '{"id":2,"v":"b"}', ''],
      ['added', '[id=4]', '', '{"id":4,"v":"d"}'],
    ])
  })

  it('pairs plain items by being equal, repeats one by one', () => {
    expect(rows('["a","b","b"]', '["b","a","c"]')).toEqual([
      ['removed', '[2]', '"b"', ''],
      ['added', '[2]', '', '"c"'],
    ])
    // the same id twice tells nothing apart
    expect(rows('[{"id":1},{"id":1}]', '[{"id":1}]')).toHaveLength(1)
  })

  it('takes one insert for one difference when order counts', () => {
    expect(rows('[1,2,3,4]', '[0,1,2,3,4]', 'order')).toEqual([['added', '[0]', '', '0']])
    expect(rows('["a","b"]', '["b","a"]', 'order')).toHaveLength(2)
    expect(rows('[1,{"x":1},3]', '[1,{"x":2},3]', 'order')).toEqual([
      ['changed', '[1].x', '1', '2'],
    ])
  })

  it('finds exactly the one thing that was changed, hundreds of times', () => {
    const random = seeded(31)
    const make = (depth: number): unknown => {
      const roll = random()
      if (depth > 3 || roll < 0.3) return Math.floor(random() * 1e6)
      const items = Array.from({ length: 1 + Math.floor(random() * 4) }, () => make(depth + 1))
      return roll < 0.6 ? items : Object.fromEntries(items.map((item, i) => [`k${i}`, item]))
    }
    const shuffled = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(shuffled)
      if (value === null || typeof value !== 'object') return value
      return Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([k, v]) => [k, shuffled(v)]),
      )
    }
    for (let run = 0; run < 400; run++) {
      const before = { root: make(0) }
      const after = shuffled(structuredClone(before)) as { root: unknown }
      const a = JSON.stringify(before)
      for (const lists of ['order', 'match'] as const)
        expect(rows(a, JSON.stringify(after), lists)).toEqual([])
      // one number somewhere becomes one no other place can hold
      let holder: Record<string, unknown> = after
      let key = 'root'
      while (typeof holder[key] === 'object') {
        holder = holder[key] as Record<string, unknown>
        const keys = Object.keys(holder)
        key = keys[Math.floor(random() * keys.length)]
      }
      holder[key] = -1
      const [change, ...more] = rows(a, JSON.stringify(after), 'order')
      expect(more, a).toEqual([])
      expect([change[0], change[3]]).toEqual(['changed', '-1'])
    }
  })
})

describe('JSON jobs', () => {
  const file = (text: string, name = 'x.json') => new File([text], name)
  const format = async (text: string, style: object) => {
    const [out] = await runData('formatJson', { file: file(text), style })
    return { name: out.file.name, text: await out.file.text(), warning: out.warning }
  }

  it('tidies, shrinks and sorts', async () => {
    expect(await format('{"b":1.50,"a":[]}', { indent: 2 })).toEqual({
      name: 'x-tidy.json',
      text: '{\n  "b": 1.50,\n  "a": []\n}\n',
      warning: undefined,
    })
    const small = await format('{ "b" : 1, "a" : 2 }', { indent: 0, sortKeys: true })
    expect([small.name, small.text]).toEqual(['x-min.json', '{"a":2,"b":1}\n'])
  })

  it('points out repeated keys and keeps them', async () => {
    const { text, warning } = await format('{"a":1,"a":2}', { indent: 0 })
    expect(text).toBe('{"a":1,"a":2}\n')
    expect(warning).toContain('"a" is repeated in one object (line 1, column 8)')
  })

  it('keeps JSON Lines as lines, unless they are to be laid out', async () => {
    const small = await format('{"a": 1}\n{"a": 2}\n', { indent: 0 })
    expect([small.name, small.text]).toEqual(['x-min.jsonl', '{"a":1}\n{"a":2}\n'])
    expect((await format('{"a":1}\n{"a":2}\n', { indent: 2 })).text).toMatch(/^\[\n/)
  })

  it('saves one value out of a tree, named after its path', async () => {
    const input = { id: 'one', file: file('{"users":[{"name":"Asha"}]}') }
    expect(await runData('treeRoot', input)).toEqual({ size: 1, holds: true })
    const [out] = await runData('treeSave', { ...input, at: [0, 0] })
    expect([out.file.name, await out.file.text()]).toEqual([
      'x-users-0.json',
      '{\n  "name": "Asha"\n}\n',
    ])
    // another file under another id is not mistaken for the first
    expect(await runData('treeRoot', { id: 'two', file: file('5') })).toEqual({
      size: 0,
      holds: false,
    })
  })

  it('names the file that is broken when comparing', async () => {
    const files = [file('{}', 'a.json'), file('{', 'b.json')]
    const options = { lists: 'match' } as const
    await expect(runData('compareJson', { files, options })).rejects.toThrow('b.json: ')
  })
})
