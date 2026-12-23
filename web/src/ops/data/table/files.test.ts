import { describe, expect, it } from 'vitest'
import { decodeText } from '../text'
import { nameColumns } from './header'
import { mergeTables, type MergeOptions } from './merge'
import { readTable } from './read'
import { splitTable } from './split'
import { validateTable } from './validate'

const table = (text: string) => nameColumns(readTable(text, ','), true)
const merge = (options: MergeOptions, ...texts: string[]) =>
  mergeTables(
    texts.map((text, i) => ({ file: `${i + 1}.csv`, table: table(text) })),
    options,
  )

describe('stacking files', () => {
  it('lines columns up by name and says which leave gaps', () => {
    const { names, rows, notes } = merge(
      { kind: 'stack', by: 'names', addSource: true },
      'id,name\n1,Asha\n',
      'name,city,id\nBen,Goa,2\n',
    )
    expect(names).toEqual(['id', 'name', 'city', 'file'])
    expect(rows).toEqual([
      ['1', 'Asha', '', '1.csv'],
      ['2', 'Ben', 'Goa', '2.csv'],
    ])
    expect(notes).toEqual(['Not every file has these columns, so they have gaps: city.'])
  })

  it('goes by position when asked, under the names of the first file', () => {
    const { names, rows, notes } = merge(
      { kind: 'stack', by: 'place', addSource: false },
      'a,b\n1,2\n',
      'x,y\n3,4\n',
    )
    expect([names, rows, notes]).toEqual([
      ['a', 'b'],
      [
        ['1', '2'],
        ['3', '4'],
      ],
      ['The files name their columns differently; the names of the first file are used.'],
    ])
  })

  it('does not take over a column that is already called file', () => {
    expect(merge({ kind: 'stack', by: 'names', addSource: true }, 'file\nx\n').names).toEqual([
      'file',
      'file_2',
    ])
  })
})

describe('joining two files', () => {
  const people = 'id,name\n1,Asha\n2,Ben\n,Nobody\n3,Cy\n'
  const orders = 'order,person,name\n10,1,first\n11,1,second\n12,9,lost\n13,,blank\n'
  const join = (keep: 'left' | 'both' | 'all', loose = false) =>
    merge({ kind: 'join', left: 'id', right: 'person', keep, loose }, people, orders)

  it('repeats a row for each match, keeps names apart, and never matches gaps', () => {
    const { names, rows, notes } = join('both')
    expect(names).toEqual(['id', 'name', 'order', 'name_2'])
    expect(rows).toEqual([
      ['1', 'Asha', '10', 'first'],
      ['1', 'Asha', '11', 'second'],
    ])
    expect(notes).toEqual([
      '1 of 4 rows in the first file has a match; 2 rows of the second have none.',
      '1 row matched more than once and is repeated.',
    ])
  })

  it('keeps rows without a match when asked', () => {
    expect(join('left').rows).toHaveLength(5)
    const { rows } = join('all')
    expect(rows).toHaveLength(7)
    // the value they were joined on is kept from whichever side has it
    expect(rows[5]).toEqual(['9', '', '12', 'lost'])
  })

  it('can ignore capitals and spaces', () => {
    const options = { kind: 'join', left: 'k', right: 'k', keep: 'both' } as const
    expect(merge({ ...options, loose: false }, 'k\nA7\n', 'k,v\na7 ,1\n').rows).toEqual([])
    expect(merge({ ...options, loose: true }, 'k\nA7\n', 'k,v\na7 ,1\n').rows).toEqual([
      ['A7', '1'],
    ])
  })

  it('takes two files, no more', () => {
    const options = { kind: 'join', left: 'k', right: 'k', keep: 'both', loose: false } as const
    expect(() => merge(options, 'k\n1\n', 'k\n1\n', 'k\n1\n')).toThrow('exactly two')
  })
})

describe('splitTable', () => {
  const numbers = table(`n\n${Array.from({ length: 10 }, (_, i) => i).join('\n')}\n`)
  const sizes = (parts: { label: string; rows: string[][] }[]) =>
    parts.map((p) => [p.label, p.rows.length])

  it('cuts by rows and into even parts, losing none', () => {
    expect(sizes(splitTable(numbers, { kind: 'rows', count: 4 }))).toEqual([
      ['1', 4],
      ['2', 4],
      ['3', 2],
    ])
    const parts = splitTable(numbers, { kind: 'parts', count: 3 })
    expect(sizes(parts)).toEqual([
      ['1', 3],
      ['2', 3],
      ['3', 4],
    ])
    expect(parts.flatMap((p) => p.rows)).toEqual(numbers.rows)
    expect(splitTable(numbers, { kind: 'parts', count: 99 })).toHaveLength(10)
  })

  it('numbers files so that they sort', () => {
    expect(splitTable(numbers, { kind: 'rows', count: 1 }).map((p) => p.label)).toEqual([
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
    ])
  })

  it('makes a file per value, under a name any system takes', () => {
    const made = splitTable(table('c,n\na/b:c,1\nx,2\n,3\na/b:c,4\nend. ,5\n'), {
      kind: 'value',
      column: 'c',
    })
    expect(sizes(made)).toEqual([
      ['a_b_c', 2],
      ['x', 1],
      ['empty', 1],
      ['end', 1],
    ])
  })

  it('refuses what makes no sense, with a reason', () => {
    for (const count of [0, 1.5, Number.NaN]) {
      expect(() => splitTable(numbers, { kind: 'rows', count })).toThrow('whole number')
    }
    const many = table(`n\n${Array.from({ length: 600 }, (_, i) => i).join('\n')}\n`)
    expect(() => splitTable(many, { kind: 'value', column: 'n' })).toThrow('600 files')
  })
})

describe('validateTable', () => {
  const check = (content: string | Uint8Array, hasHeader = true) => {
    const decoded = decodeText(
      typeof content === 'string' ? new TextEncoder().encode(content) : content,
    )
    const { facts, findings } = validateTable(decoded, readTable(decoded.text), hasHeader)
    return {
      facts: Object.fromEntries(facts),
      found: findings.map((f) => `${f.line}: ${f.problem}`),
    }
  }

  it('finds nothing wrong with a sound file, and describes it', () => {
    expect(check('id;name\r\n1;"a\r\nb"\r\n2;c\r\n')).toEqual({
      facts: {
        Rows: '2',
        Columns: '2',
        Separator: 'semicolon',
        Text: 'UTF-8',
        'Line endings': 'Windows',
      },
      found: [],
    })
  })

  it('gives the line of uneven and empty rows, past cells that hold line breaks', () => {
    expect(check('a,b\n"1\n1",2\n3\n\n4,5,6\n\n').found).toEqual([
      '4: 1 cell here, where the names have 2',
      '5: An empty line',
      '6: 3 cells here, where the names have 2',
      '7: An empty line at the end',
    ])
  })

  it('looks at the names', () => {
    expect(check('id,, Id ,x\n1,2,3,4\n').found).toEqual([
      '1: Column 2 has no name',
      '1: The name " Id " has spaces around it',
      '1: Columns 1 and 3 are both called "Id"',
    ])
  })

  it('finds quotes that go wrong', () => {
    expect(check('a,b\n"x"y,1\nz,"never\n1,2\n').found).toEqual([
      '2: There is text right after a closing quote',
      '3: A quote opens here and never closes, so the rest of the file is one cell',
    ])
  })

  it('notices the encoding, lost characters and mixed line endings', () => {
    expect(
      check(new Uint8Array([0x61, 0x2c, 0xe9, 0x0a, 0x31, 0x2c, 0x32, 0x0a])).found[0],
    ).toContain('not UTF-8')
    expect(check('a,b\n1,Jos\uFFFD\n').found[0]).toMatch(/^2: Characters were already lost/)
    expect(check('a,b\r\n1,2\n').facts['Line endings']).toBe('mixed: Windows, Mac and Linux')
  })

  it('holds rows to the usual width when there are no names', () => {
    expect(check('1,2\n3\n4,5\n', false).found).toEqual(['2: 1 cell here, where most rows have 2'])
  })
})
