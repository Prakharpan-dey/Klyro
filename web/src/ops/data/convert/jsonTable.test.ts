import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse'
import { jsonToTable, type ListStyle } from './jsonTable'

const table = (text: string, lists: ListStyle = 'cell') => jsonToTable(parseJson(text).value, lists)

describe('jsonToTable', () => {
  it('collects columns in the order they appear, and fills what is missing', () => {
    expect(table('[{"b":1,"a":"x"},{"a":null,"c":true}]')).toEqual({
      names: ['b', 'a', 'c'],
      rows: [
        ['1', 'x', ''],
        ['', '', 'true'],
      ],
      notes: [],
    })
  })

  it('names nested values by their path and keeps numbers as written', () => {
    const { names, rows } = table(
      '[{"id":12345678901234567890,"at":{"city":"Pune","geo":{"x":1.50}}}]',
    )
    expect(names).toEqual(['id', 'at.city', 'at.geo.x'])
    expect(rows).toEqual([['12345678901234567890', 'Pune', '1.50']])
  })

  it('keeps lists in one cell, or gives each item a column', () => {
    const text = '[{"tags":["a","b"],"none":[],"empty":{}}]'
    expect(table(text)).toMatchObject({
      names: ['tags', 'none', 'empty'],
      rows: [['["a","b"]', '[]', '{}']],
    })
    expect(table(text, 'columns')).toMatchObject({
      names: ['tags.0', 'tags.1', 'none', 'empty'],
      rows: [['a', 'b', '[]', '{}']],
    })
  })

  it('finds the list inside a wrapper and says what it left out', () => {
    const { rows, notes } = table('{"count":2,"items":[{"a":1},{"a":2}]}')
    expect(rows).toEqual([['1'], ['2']])
    expect(notes[0]).toContain('"items"; the one other value beside it is not')
    // two lists leave no way to tell, so the whole is one record
    expect(table('{"a":[{"x":1}],"b":[{"x":2}]}').names).toEqual(['a', 'b'])
  })

  it('reads a list of lists as rows, and a list of plain values as one column', () => {
    expect(table('[["id","name"],[1,"Asha"],[2]]')).toMatchObject({
      names: ['id', 'name'],
      rows: [
        ['1', 'Asha'],
        ['2', ''],
      ],
    })
    expect(table('[1,"b",null]')).toMatchObject({ names: ['value'], rows: [['1'], ['b'], ['']] })
  })

  it('never drops a value whose name is taken', () => {
    const { names, rows, notes } = table('[{"a.b":1,"a":{"b":2}},{"x":1,"x":2,"x":3}]')
    expect(names).toEqual(['a.b', 'a.b_2', 'x', 'x_2', 'x_3'])
    expect(rows).toEqual([
      ['1', '2', '', '', ''],
      ['', '', '1', '2', '3'],
    ])
    expect(notes[0]).toContain('3 values had a name already in use')
  })

  it('takes a single record and an empty list', () => {
    expect(table('{"a":1}').rows).toEqual([['1']])
    expect(table('[]')).toMatchObject({ names: [], rows: [] })
  })
})
