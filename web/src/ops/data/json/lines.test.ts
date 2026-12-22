import { describe, expect, it } from 'vitest'
import { parseJsonOrLines } from './lines'
import { toPlain } from './parse'

const read = (text: string) => {
  const { value, lines } = parseJsonOrLines(text)
  return [lines, toPlain(value)]
}

describe('parseJsonOrLines', () => {
  it('reads JSON however it is laid out', () => {
    expect(read('[\n1,\n2\n]')).toEqual([false, [1, 2]])
    expect(read('{"a":1}')).toEqual([false, { a: 1 }])
  })

  it('reads one value per line, blank lines and all', () => {
    expect(read('\n{"a":1}\r\n\n{"a":2}\n')).toEqual([true, [{ a: 1 }, { a: 2 }]])
  })

  it('gives the line a mistake is on in either form', () => {
    expect(() => read('{"a":1}\n{"a":}\n')).toThrow('line 2, column 6')
    expect(() => read('[\n{"a":1}\n{"a":2}\n]')).toThrow('line 3, column 1')
    expect(() => read('{"a":1,}\n{"a":2}')).toThrow('line 1, column 7')
  })

  it('says where a key is repeated', () => {
    expect(parseJsonOrLines('{"a":1}\n{"a":1,"a":2}').repeats).toEqual([
      { key: 'a', line: 2, column: 8 },
    ])
  })
})
