import { describe, expect, it } from 'vitest'
import { nameColumns } from './header'
import { readTable } from './read'

const named = (text: string, hasHeader = true) => nameColumns(readTable(text, ','), hasHeader)

describe('nameColumns', () => {
  it('takes the first row as names and says nothing when all is well', () => {
    expect(named('id,name\n1,Asha\n')).toEqual({
      names: ['id', 'name'],
      rows: [['1', 'Asha']],
      notes: [],
    })
  })

  it('names what has no name, and repeats, without taking a name in use', () => {
    const { names, notes } = named('a,,a,a_2,a\n1,2,3,4,5\n')
    expect(names).toEqual(['a', 'column_2', 'a_3', 'a_2', 'a_4'])
    expect(notes.join()).toContain(
      '3 columns got a new name, since the old one was missing or repeated: column_2, a_3, a_4',
    )
  })

  it('gives cells past the last name a column, and counts uneven rows', () => {
    const { names, rows, notes } = named('a,b\n1\n1,2,3\n1,2\n')
    expect(names).toEqual(['a', 'b', 'column_3'])
    expect(rows).toEqual([['1'], ['1', '2', '3'], ['1', '2']])
    expect(notes.join()).toContain('2 rows have more or fewer')
  })

  it('leaves blank lines out and says how many', () => {
    const { rows, notes } = named('\na\n\n1\n')
    expect(rows).toEqual([['1']])
    expect(notes).toEqual(['2 blank lines were left out.'])
  })

  it('numbers the columns when there is no header', () => {
    expect(named('1,2\n3,4\n', false)).toMatchObject({
      names: ['column_1', 'column_2'],
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
      notes: [],
    })
  })

  it('passes on a quote that never closes', () => {
    expect(named('a,b\n1,"2\n3,4').notes.join()).toContain('line 2 is never closed')
  })
})
