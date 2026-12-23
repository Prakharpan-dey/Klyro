import { describe, expect, it } from 'vitest'
import { changeTable } from './change'
import { cleanTable, type CleanOptions } from './clean'
import { arrangeColumns } from './columns'
import { dedupeTable, type DedupeOptions } from './dedupe'
import { nameColumns, type NamedTable } from './header'
import { readTable } from './read'
import { looseNumber } from './amount'
import { viewTable, type Test, type ViewOptions } from './view'

const table = (text: string): NamedTable => nameColumns(readTable(text, ','), true)

describe('viewTable', () => {
  const people = table(
    'name,n,day\nAsha,10,2026-01-05\njosé,9,2025-12-31\nBen,"1,200",\n,,2026-02-01\n',
  )
  const names = (options: Partial<ViewOptions>) =>
    viewTable(people, { search: '', filters: [], ...options }).rows.map((row) => row[0])

  it('sorts numbers by size, text by the alphabet, and empty cells last both ways', () => {
    expect(names({ sort: { column: 'n', descending: false } })).toEqual(['josé', 'Asha', 'Ben', ''])
    expect(names({ sort: { column: 'n', descending: true } })).toEqual(['Ben', 'Asha', 'josé', ''])
    expect(names({ sort: { column: 'name', descending: false } })).toEqual([
      'Asha',
      'Ben',
      'josé',
      '',
    ])
    expect(names({ sort: { column: 'day', descending: true } })).toEqual([
      '',
      'Asha',
      'josé',
      'Ben',
    ])
  })

  it.each<[Test, string, string, string[]]>([
    ['contains', 'name', 'S', ['Asha', 'josé']],
    ['lacks', 'name', 's', ['Ben', '']],
    ['is', 'name', 'ben', ['Ben']],
    ['is-not', 'name', 'ben', ['Asha', 'josé', '']],
    ['starts', 'name', 'j', ['josé']],
    ['ends', 'name', 'a', ['Asha']],
    ['more', 'n', '9.5', ['Asha', 'Ben']],
    ['less', 'n', '10', ['josé']],
    ['more', 'day', '2025-12-31', ['Asha', '']],
    ['empty', 'day', '', ['Ben']],
    ['filled', 'name', '', ['Asha', 'josé', 'Ben']],
  ])('filters: %s on %s with %j', (test, column, value, left) => {
    expect(names({ filters: [{ column, test, value }] })).toEqual(left)
  })

  it('needs every filter and the search, and skips a filter not filled in yet', () => {
    const filters = [
      { column: 'name', test: 'contains', value: 's' },
      { column: 'n', test: 'more', value: '' },
    ] as const
    expect(names({ filters: [...filters] })).toEqual(['Asha', 'josé'])
    expect(names({ filters: [...filters], search: '2025' })).toEqual(['josé'])
  })

  it('leaves equal rows in the order they came', () => {
    const same = table('k,i\nb,1\na,2\nb,3\na,4\n')
    const { rows } = viewTable(same, {
      search: '',
      filters: [],
      sort: { column: 'k', descending: true },
    })
    expect(rows.map((row) => row[1])).toEqual(['1', '3', '2', '4'])
  })

  it('names a column that is not there', () => {
    expect(() => names({ sort: { column: 'x', descending: true } })).toThrow('no column called x')
  })

  it('reads grouped numbers, but not dates or codes', () => {
    expect(['1,250.50', '-3', ' 7 ', '+2'].map(looseNumber)).toEqual([1250.5, -3, 7, 2])
    expect(['1,25', '2026-01-05', '1e5', '', '12a'].map(looseNumber)).toEqual(
      Array(5).fill(undefined),
    )
  })
})

describe('cleanTable', () => {
  const off: CleanOptions = {
    columns: [],
    trim: false,
    squeeze: false,
    markers: false,
    letters: 'keep',
    dropRows: false,
    dropColumns: false,
    missing: 'keep',
    fill: '',
  }
  const clean = (text: string, options: Partial<CleanOptions>) =>
    cleanTable(table(text), { ...off, ...options })

  it('changes nothing when nothing is asked', () => {
    expect(clean(' a ,b\n x  y ,N/A\n,\n', {})).toMatchObject({
      names: [' a ', 'b'],
      rows: [
        [' x  y ', 'N/A'],
        ['', ''],
      ],
      done: [],
    })
  })

  it('trims every kind of space, names included, and counts the cells', () => {
    const { names, rows, done } = clean(' a ,b\n\u00a0x  y\u200b ,ok\n', { trim: true })
    expect([names, rows, done]).toEqual([
      ['a', 'b'],
      [['x  y', 'ok']],
      ['1 cell tidied', '1 column name tidied'],
    ])
  })

  it('leaves a name alone when trimming would make two the same, or it was not chosen', () => {
    expect(clean('a, a\n1,2\n', { trim: true }).names).toEqual(['a', ' a'])
    expect(clean(' a, b\n1,2\n', { trim: true, columns: [' a'] }).names).toEqual(['a', ' b'])
  })

  it('squeezes spaces but not line breaks', () => {
    expect(clean('a\n"x   y\n\nz"\n', { squeeze: true }).rows).toEqual([['x y\n\nz']])
  })

  it('empties placeholders, then fills or drops what is missing', () => {
    const text = 'a,b\n1,N/A\n-,x\n3,null\n'
    const gaps = clean(text, { markers: true })
    expect(gaps.rows).toEqual([
      ['1', ''],
      ['', 'x'],
      ['3', ''],
    ])
    expect(gaps.done).toEqual(['3 placeholders emptied'])
    expect(clean(text, { markers: true, missing: 'fill', fill: '0' }).rows[1]).toEqual(['0', 'x'])
    expect(clean(text, { markers: true, missing: 'above' }).rows).toEqual([
      ['1', ''],
      ['1', 'x'],
      ['3', 'x'],
    ])
    expect(clean(text, { markers: true, missing: 'drop', columns: ['a'] }).rows).toHaveLength(2)
  })

  it('drops empty rows and columns, and does not fill a dropped column', () => {
    const { names, rows, done } = clean('a,b,c\n1,,2\n , ,\n', {
      dropRows: true,
      dropColumns: true,
      missing: 'fill',
      fill: '?',
    })
    expect([names, rows]).toEqual([['a', 'c'], [['1', '2']]])
    expect(done).toEqual(['1 empty row dropped', '1 empty column dropped'])
  })

  it('changes capitals only in the columns named', () => {
    const { rows } = clean("a,b\njosé o'NEIL-smith,JOSÉ\n", { letters: 'title', columns: ['a'] })
    expect(rows).toEqual([["José O'neil-Smith", 'JOSÉ']])
  })
})

describe('dedupeTable', () => {
  const text = 'id,mail\n1,a@x\n2,b@x\n3,A@x \n1,a@x\n'
  const ids = (options: Partial<DedupeOptions>) => {
    const made = dedupeTable(table(text), {
      columns: [],
      keep: 'first',
      loose: false,
      show: 'unique',
      ...options,
    })
    return [made.rows.map((row) => row[0]).join(''), made.repeated]
  }

  it('compares whole rows, or only some columns', () => {
    expect(ids({})).toEqual(['123', 1])
    expect(ids({ columns: ['mail'], loose: true })).toEqual(['12', 2])
    expect(ids({ columns: ['mail'], loose: true, keep: 'last' })).toEqual(['21', 2])
  })

  it('shows every row that has a repeat', () => {
    expect(ids({ show: 'repeats' })).toEqual(['11', 1])
  })

  it('does not confuse cells that only look alike put together', () => {
    const two = table('a,b\nx,yz\nxy,z\n')
    const options: DedupeOptions = { columns: [], keep: 'first', loose: false, show: 'unique' }
    expect(dedupeTable(two, options).rows).toHaveLength(2)
  })
})

describe('arrangeColumns', () => {
  const people = table('id,name,city\n7,Asha Devi Rao,Pune\n8,José,\n')

  it('picks, orders, renames, splits and joins', () => {
    const part = { kind: 'part', column: 'name', by: ' ', parts: 2 } as const
    const { names, rows } = arrangeColumns(people, [
      { name: 'town', from: { kind: 'cell', column: 'city' } },
      { name: 'first', from: { ...part, part: 0 } },
      { name: 'rest', from: { ...part, part: 1 } },
      { name: 'both', from: { kind: 'join', columns: ['id', 'city'], by: '-' } },
    ])
    expect(names).toEqual(['town', 'first', 'rest', 'both'])
    expect(rows).toEqual([
      ['Pune', 'Asha', 'Devi Rao', '7-Pune'],
      ['', 'José', '', '8'],
    ])
  })

  it('warns about equal names and refuses to save nothing', () => {
    const plan = ['id', 'city'].map((column) => ({
      name: 'x',
      from: { kind: 'cell' as const, column },
    }))
    expect(arrangeColumns(people, plan).notes[0]).toContain('called "x"')
    expect(() => arrangeColumns(people, [])).toThrow('No columns')
  })
})

describe('changeTable', () => {
  it('sums up what was done', () => {
    const rows = table('a\n1\n1\n2\n')
    const dedupe: DedupeOptions = { columns: [], keep: 'first', loose: false, show: 'unique' }
    expect(changeTable(rows, { kind: 'dedupe', options: dedupe }).summary).toBe(
      '1 row removed · 2 left',
    )
    const filters = [{ column: 'a', test: 'is', value: '2' } as const]
    expect(changeTable(rows, { kind: 'view', options: { search: '', filters } }).summary).toBe(
      '1 of 3 rows',
    )
  })
})
