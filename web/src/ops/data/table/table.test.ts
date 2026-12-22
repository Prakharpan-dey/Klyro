import { describe, expect, it } from 'vitest'
import { seeded } from '../random'
import { exactNumber } from './number'
import { DELIMITERS, readTable, sniffDelimiter } from './read'
import { formulaNote, isFormula, writeTable } from './write'

describe('readTable', () => {
  const rows = (text: string) => readTable(text, ',').rows

  it('keeps every cell as written', () => {
    expect(rows(' a , 007 ,\n1.50,,x\n')).toEqual([
      [' a ', ' 007 ', ''],
      ['1.50', '', 'x'],
    ])
  })

  it('reads quotes, doubled quotes, delimiters and line breaks inside a cell', () => {
    expect(rows('"a,b","say ""hi""","two\r\nlines",""\n')).toEqual([
      ['a,b', 'say "hi"', 'two\r\nlines', ''],
    ])
  })

  it('takes a quote in the middle of a cell for what it is', () => {
    expect(rows('5" pipe,it"s')).toEqual([['5" pipe', 'it"s']])
  })

  it('keeps blank rows, uneven rows and a last empty cell', () => {
    expect(rows('a,b\n\nc\nd,')).toEqual([['a', 'b'], [''], ['c'], ['d', '']])
  })

  it('knows all three line endings, and a last line without one', () => {
    for (const end of ['\n', '\r\n', '\r']) {
      expect(rows(`a,b${end}c,d`), JSON.stringify(end)).toEqual([
        ['a', 'b'],
        ['c', 'd'],
      ])
    }
  })

  it('has no rows in an empty file, and drops a byte-order mark', () => {
    expect(rows('')).toEqual([])
    expect(rows('\uFEFFid,name')).toEqual([['id', 'name']])
  })

  it('gives the line each row starts on, past cells that hold line breaks', () => {
    expect(readTable('a\n"b\nb\r\nb"\nc\n\nd', ',').lines).toEqual([1, 2, 5, 6, 7])
  })

  it('reports a quote that never closes, and text after a closing one', () => {
    const open = readTable('a,b\nc,"d\ne,f\n', ',')
    expect(open.problems).toEqual([{ line: 2, kind: 'open-quote' }])
    expect(open.rows[1]).toEqual(['c', 'd\ne,f\n'])

    const after = readTable('a\n"b"c,d', ',')
    expect(after.problems).toEqual([{ line: 2, kind: 'after-quote' }])
    expect(after.rows[1]).toEqual(['bc', 'd'])
  })
})

describe('sniffDelimiter', () => {
  it('finds each delimiter', () => {
    for (const d of DELIMITERS) expect(sniffDelimiter(`a${d}b${d}c\n1${d}2${d}3\n`)).toBe(d)
  })

  it('is not fooled by prose or by decimal commas', () => {
    expect(sniffDelimiter('id,note\n1,one; two; three\n2,four\n')).toBe(',')
    expect(sniffDelimiter('name;price\nTea;1,50\nMilk;0,99\n')).toBe(';')
    expect(sniffDelimiter('id,note\n1,"a|b|c"\n2,"d|e"\n')).toBe(',')
  })

  it('prefers an even table to a wider one', () => {
    expect(sniffDelimiter('a|b|c,d\n1,2\n3,4\n')).toBe(',')
  })

  it('settles on a comma when there is one column or nothing', () => {
    expect(sniffDelimiter('name\nAsha\n')).toBe(',')
    expect(sniffDelimiter('')).toBe(',')
  })
})

describe('writeTable', () => {
  it('quotes only what needs it, unless told to quote everything', () => {
    const rows = [['a', 'b,c', 'd"e', ' f ', '']]
    expect(writeTable(rows, { delimiter: ',' })).toBe('a,"b,c","d""e", f ,\r\n')
    expect(writeTable(rows, { delimiter: ',', quote: 'all' })).toBe('"a","b,c","d""e"," f ",""\r\n')
    expect(writeTable(rows, { delimiter: ';' })).toBe('a;b,c;"d""e"; f ;\r\n')
  })

  it('starts with a mark only when asked', () => {
    expect(writeTable([['a']], { delimiter: ',', mark: true, lineEnding: '\n' })).toBe('\uFEFFa\n')
  })

  it('gives back the same rows for thousands of awkward tables', () => {
    const random = seeded(4)
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)]
    const bits = [
      'a',
      '1',
      ' ',
      '"',
      '""',
      ',',
      ';',
      '\t',
      '|',
      '\n',
      '\r\n',
      '\r',
      'é',
      'न',
      '😀',
      '\uFEFF',
    ]
    for (let run = 0; run < 3000; run++) {
      const table = Array.from({ length: Math.floor(random() * 5) }, () =>
        Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
          Array.from({ length: Math.floor(random() * 5) }, () => pick(bits)).join(''),
        ),
      )
      const delimiter = pick(DELIMITERS)
      const text = writeTable(table, {
        delimiter,
        quote: pick(['needed', 'all'] as const),
        lineEnding: pick(['\n', '\r\n'] as const),
        mark: random() < 0.5,
      })
      const back = readTable(text, delimiter)
      expect(back.rows, JSON.stringify(text)).toEqual(table)
      expect(back.problems).toEqual([])
    }
  })
})

describe('formulas', () => {
  it('knows what a spreadsheet would run from what only looks like it', () => {
    for (const cell of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1', '=HYPERLINK("x")']) {
      expect(isFormula(cell), cell).toBe(true)
    }
    for (const cell of ['-5', '+44 20 7946 0958', '-1,250.50', '-', '', 'a=b', '(5)', "'=1"]) {
      expect(isFormula(cell), cell).toBe(false)
    }
  })

  it('disarms them only when asked, and counts them otherwise', () => {
    const rows = [['=1+1', '-5', 'x']]
    expect(writeTable(rows, { delimiter: ',', safe: true })).toBe("'=1+1,-5,x\r\n")
    expect(writeTable(rows, { delimiter: ',' })).toBe('=1+1,-5,x\r\n')
    expect(formulaNote(rows)).toContain('1 cell starts')
    expect(formulaNote([['-5']])).toBeUndefined()
  })
})

describe('exactNumber', () => {
  it('takes only numbers that would be written back the same', () => {
    expect(['0', '-5', '12.5', '9007199254740991'].map(exactNumber)).toEqual([
      0, -5, 12.5, 9007199254740991,
    ])
    for (const cell of [
      '',
      ' 1',
      '007',
      '1.50',
      '1e5',
      '+4',
      '-0',
      '.5',
      '1,000',
      'NaN',
      '12345678901234567890',
      '0.1234567890123456789',
    ]) {
      expect(exactNumber(cell), cell).toBeUndefined()
    }
  })
})
