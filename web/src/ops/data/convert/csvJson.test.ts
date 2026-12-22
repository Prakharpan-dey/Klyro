import { describe, expect, it } from 'vitest'
import { seeded } from '../random'
import { readTable, type TableText } from '../table/read'
import { csvToJson, type CsvToJsonOptions } from './csvJson'

const base: CsvToJsonOptions = { shape: 'objects', hasHeader: true, typed: true, indent: 2 }
const convert = (text: string, options: Partial<CsvToJsonOptions> = {}) =>
  csvToJson(readTable(text, ','), { ...base, ...options }).parts.join('')

describe('csvToJson', () => {
  const people = 'id,name,ok\n1,Asha,true\n2,"J ""Z""",FALSE\n'

  it('writes objects laid out as JSON.stringify does', () => {
    const records = [
      { id: 1, name: 'Asha', ok: true },
      { id: 2, name: 'J "Z"', ok: false },
    ]
    expect(convert(people)).toBe(`${JSON.stringify(records, null, 2)}\n`)
    expect(convert(people, { indent: 0 })).toBe(`${JSON.stringify(records)}\n`)
  })

  it('writes arrays with the names first, and one record per line', () => {
    expect(convert(people, { shape: 'arrays', indent: 0 })).toBe(
      '[["id","name","ok"],[1,"Asha",true],[2,"J \\"Z\\"",false]]\n',
    )
    expect(convert(people, { shape: 'lines' })).toBe(
      '{"id":1,"name":"Asha","ok":true}\n{"id":2,"name":"J \\"Z\\"","ok":false}\n',
    )
  })

  it('types a column only when every filled cell agrees and nothing would change', () => {
    const text =
      'zip,n,big,price,mixed,flag\n00123,1,1234567890123456,1.50,1,true\n12345,,2,2.00,x,1\n'
    expect(convert(text, { shape: 'lines' })).toBe(
      '{"zip":"00123","n":1,"big":"1234567890123456","price":1.50,"mixed":"1","flag":"true"}\n' +
        '{"zip":"12345","n":null,"big":"2","price":2.00,"mixed":"x","flag":"1"}\n',
    )
  })

  it('keeps everything as text when asked, and tells missing from empty', () => {
    expect(convert('a,b\n1,\n2\n', { typed: false, shape: 'lines' })).toBe(
      '{"a":"1","b":""}\n{"a":"2","b":null}\n',
    )
  })

  it('writes an empty list for a header alone', () => {
    expect(convert('a,b\n')).toBe('[]\n')
    expect(convert('a,b\n', { shape: 'lines' })).toBe('')
  })

  it('writes JSON that holds every cell, whatever is in it and however long', () => {
    const random = seeded(11)
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
    const bits = ['a', '0', '7', '.', '-', '"', '\\', ',', '\n', 'é', '😀', '\u2028', '__proto__']
    const rows = Array.from({ length: 12_001 }, () =>
      Array.from({ length: 3 }, () => `x${Array.from({ length: 4 }, () => pick(bits)).join('')}`),
    )
    const table: TableText = {
      rows: [['a', '__proto__', 'c'], ...rows],
      lines: [],
      delimiter: ',',
      problems: [],
    }
    for (const indent of [0, 2]) {
      for (const shape of ['objects', 'arrays'] as const) {
        const made = csvToJson(table, { ...base, shape, indent })
        expect(made.parts.length).toBeGreaterThan(3)
        const back = JSON.parse(made.parts.join('')) as object[]
        const cells =
          shape === 'arrays' ? back.slice(1) : back.map((record) => Object.values(record))
        expect(cells).toEqual(rows)
      }
    }
  })
})
