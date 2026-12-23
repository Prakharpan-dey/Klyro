import { describe, expect, it } from 'vitest'
import { XML_HEADER, zipParts } from '../office/ooxml'
import { chartData, describeColumns, type ChartOptions } from './chart/data'
import { drawChart } from './chart/draw'
import { jsonToTypes } from './convert/typescript'
import { yamlToJson } from './convert/yaml'
import { parseJson } from './json/parse'
import { printJson } from './json/print'
import { runData } from './run'
import type { Change } from './table/change'
import { nameColumns } from './table/header'
import { profileTable } from './table/profile'
import { readTable, sniffDelimiter } from './table/read'
import { cleanTable } from './table/clean'
import { splitTable } from './table/split'
import { decodeText } from './text'
import { looseNumber } from './table/amount'
import { viewTable } from './table/view'
import { isFormula, writeTable } from './table/write'

// each of these was found by hand on a finished build, and stays found

const table = (text: string) => nameColumns(readTable(text, ','), true)
const csv = (text: string, name = 'x.csv') => new File([text], name)
const chart = (text: string, options: Partial<ChartOptions> = {}) =>
  chartData(table(text), describeColumns(table(text)), { kind: 'bar', combine: 'sum', ...options })

describe('numbers that were rounded or not read', () => {
  it('keeps thirteen digits and more in statistics and charts', () => {
    const [column] = profileTable(table('t\n1766400000123\n1766400000125\n1766400000127\n'))
    expect(column).toMatchObject({
      middle: 1766400000125,
      average: 1766400000125,
      total: 5299200000375,
    })
    expect(chart('c,n\na,1234567890123\n').series[0].values).toEqual([1234567890123])
  })

  it('takes whole numbers too long to hold for codes, and keeps them exact', () => {
    const [column] = profileTable(table('n\n12345678901234567890\n12345678901234567891\n'))
    expect(column).toMatchObject({
      kind: 'text',
      smallest: '12345678901234567890',
      largest: '12345678901234567891',
    })
  })

  it('adds up decimals without dust', () => {
    const cells = Array.from({ length: 1000 }, () => '0.1').join('\n')
    expect(profileTable(table(`n\n${cells}\n`))[0].total).toBe(100)
  })

  it('reads Indian grouping, a bare point and a signed exponent', () => {
    expect(['1,25,000', '12,34,56,789.5', '.5', '4e-05', '-1.2E+3'].map(looseNumber)).toEqual([
      125000, 123456789.5, 0.5, 0.00004, -1200,
    ])
    expect(['1,2,3', '1,25', '1e5', '.', '1e+999'].map(looseNumber)).toEqual(
      Array(5).fill(undefined),
    )
    expect(profileTable(table('p\n"₹1,25,000"\n₹50\n'))[0]).toMatchObject({
      kind: 'number',
      total: 125050,
    })
  })

  it('does not take a small number for a formula', () => {
    for (const cell of ['-1.5e-7', '-$5', '-5%', '+3E+4']) expect(isFormula(cell), cell).toBe(false)
    for (const cell of ['-A1', '+cmd|x', '=1']) expect(isFormula(cell), cell).toBe(true)
  })
})

describe('workbooks', () => {
  const book = async (cells: string, state = '') =>
    new File(
      [
        (await zipParts({
          'xl/workbook.xml': `${XML_HEADER}<workbook><sheets><sheet name="S" sheetId="1"${state}/></sheets></workbook>`,
          'xl/worksheets/sheet1.xml': `${XML_HEADER}<worksheet><sheetData><row r="1">${cells}</row></sheetData></worksheet>`,
        })) as Uint8Array<ArrayBuffer>,
      ],
      'b.xlsx',
    )
  const style = { delimiter: ',' } as const

  it('writes long whole numbers digit for digit', async () => {
    const file = await book(
      '<c r="A1"><v>1234567890123451</v></c><c r="B1"><v>12345678901234567890</v></c><c r="C1"><v>0.30000000000000004</v></c>',
    )
    const [out] = await runData('excelToCsv', { file, style })
    expect(await out.file.text()).toBe('1234567890123451,12345678901234567890,0.3\r\n')
  })

  it('says when formulas have no result, and that a sheet is hidden', async () => {
    const file = await book(
      '<c r="A1"><v>1</v></c><c r="B1"><f>A1+1</f><v></v></c><c r="C1"><f>A1</f><v>1</v></c>',
      ' state="veryHidden"',
    )
    const [out] = await runData('excelToCsv', { file, style })
    expect(out.warning).toContain('hidden in the workbook')
    const bare = await book(
      '<c r="A1"><v>1</v></c><c r="B1"><f>A1+1</f><v></v></c><c r="C1"><f>A1</f></c><c r="D1" t="str"><f>A1</f><v></v></c>',
    )
    const [other] = await runData('excelToCsv', { file: bare, style })
    expect(other.warning).toContain('2 formulas were saved without a result')
  })

  it('skips a file that cannot be read, by name, and keeps the rest', async () => {
    const files = [csv('a\n1\n', 'good.csv'), csv('', 'empty.csv')]
    const [out] = await runData('csvToExcel', { files, hasHeader: true, name: 'b' })
    expect(out.note).toBe('1 sheet · 1 row')
    expect(out.warning).toContain('Skipped empty.csv: There is nothing in this file.')
    await expect(
      runData('csvToExcel', { files: files.slice(1), hasHeader: true, name: 'b' }),
    ).rejects.toThrow('nothing in this file')
  })

  it('says when control characters could not go in', async () => {
    const [out] = await runData('csvToExcel', {
      files: [csv('a\nx\u0001y\n')],
      hasHeader: true,
      name: 'b',
    })
    expect(out.warning).toContain('left out of 1 cell')
  })
})

describe('YAML going to JSON', () => {
  const read = (text: string) => {
    const { value, notes } = yamlToJson(text)
    return [printJson(value, { indent: 0 }), notes.join(' ')]
  }

  it('keeps whole numbers exact however they are written', () => {
    expect(read('[+12345678901234567890, 0x1FFFFFFFFFFFFFFF, 0o17, -7]')[0]).toBe(
      '[12345678901234567890,2305843009213693951,15,-7]',
    )
  })

  it('says what could not be kept', () => {
    expect(read('zip: 01234')).toEqual([
      '{"zip":1234}',
      expect.stringContaining('01234 is a number in YAML'),
    ])
    expect(read('a: !Ref Foo')).toEqual([
      '{"a":"Foo"}',
      expect.stringContaining('tags such as !Ref'),
    ])
    expect(read('200: ok\n"200": other')).toEqual([
      '{"200":"other"}',
      expect.stringContaining('"200" is there twice'),
    ])
  })

  it('goes by the version of YAML the file names', () => {
    expect(read('%YAML 1.1\n---\n[012, 0755]')[0]).toBe('[10,493]')
    expect(read('n: 01.50')).toEqual(['{"n":1.50}', expect.stringContaining('01.50 is a number')])
  })

  it('keeps the keys of an ordered map', () => {
    expect(read('!!omap [a: 1, b: 2]')[0]).toBe('{"a":1,"b":2}')
  })
})

describe('telling a table from JSON', () => {
  const options = { dialect: 'sqlite', table: 't', create: false, emptyIsNull: true } as const
  const sql = async (text: string, name: string) => {
    const [out] = await runData('tableToSql', { file: csv(text, name), hasHeader: true, options })
    return out.file.text()
  }

  it('goes by the name first, then by what JSON could start with', async () => {
    expect(await sql('[id],name\n1,a\n', 'x.csv')).toContain('"[id]"')
    expect(await sql('[id],name\n1,a\n', 'pasted')).toContain('"[id]"')
    expect(await sql('[{"id":1}]', 'pasted')).toContain('"id"')
    await expect(sql('[{"id":1,}]', 'pasted')).rejects.toThrow('Remove this comma')
    await expect(sql("{'a': 1}", 'pasted')).rejects.toThrow('double quotes')
    expect(await sql('[2024],n\n1,2\n', 'pasted')).toContain('"[2024]"')
  })
})

describe('names', () => {
  it('keeps the vowel signs of Hindi', () => {
    const { text } = jsonToTypes(parseJson('{"हिन्दी":{"a":1}}').value, {
      root: 'Root',
      style: 'type',
    })
    expect(text).toContain('  हिन्दी: हिन्दी\n')
  })

  it('finds the singular of common words', () => {
    const words = ['addresses', 'statuses', 'series', 'movies', 'boxes', 'cities', 'causes', 'news']
    const data = Object.fromEntries(words.map((word, i) => [word, [{ [`f${i}`]: 1 }]]))
    const { text } = jsonToTypes(parseJson(JSON.stringify(data)).value, {
      root: 'Root',
      style: 'type',
    })
    for (const name of ['Address', 'Status', 'SeriesItem', 'Movie', 'Box', 'City', 'Cause']) {
      expect(text).toContain(`export type ${name} =`)
    }
  })
})

describe('charts', () => {
  const draw = (text: string, options: Partial<ChartOptions> = {}, width = 960) =>
    drawChart(chart(text, options), { title: '', theme: 'light', width }).svg
  const days = (n: number) =>
    Array.from(
      { length: n },
      (_, i) => `${new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)},${(i * 7) % 11}`,
    ).join('\n')

  it('tells close numbers apart on an axis', () => {
    const svg = draw('d,n\n2026-01-01,100003\n2026-01-02,100057\n', { kind: 'line' })
    const ticks = [...svg.matchAll(/text-anchor="end"[^>]*>([^<]+)</g)].map((m) => m[1])
    expect(new Set(ticks).size).toBe(ticks.length)
  })

  it('writes years as years', () => {
    const svg = draw('year,n\n1990,1\n2020,5\n', { kind: 'scatter', x: 'year', y: ['n'] })
    expect(svg).toContain('>1990<')
  })

  it('keeps dates in order as bars, and says which are left out', () => {
    const made = chart(`d,n\n${days(60)}\n`)
    expect(made.labels).toEqual(made.labels.toSorted())
    expect([made.labels.length, made.labels.at(-1)]).toEqual([40, '2026-03-01'])
    expect(made.notes[0]).toContain('latest 40 of 60')
  })

  it('says when a line of names is thinned', () => {
    const names = Array.from({ length: 6000 }, (_, i) => `n${i},1`).join('\n')
    expect(chart(`c,n\n${names}\n`, { kind: 'line' }).notes[0]).toContain('4,000 of 6,000')
  })

  it('does not call two things Other', () => {
    const rows = Array.from({ length: 20 }, (_, i) => `c${i},1`).join('\n')
    const { labels } = chart(`c,n\nOther,99\n${rows}\n`, { kind: 'pie' })
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('keeps the numbers of bars below zero clear of the names', () => {
    const rows = Array.from({ length: 14 }, (_, i) => `row number ${i},${-987654.321 + i}`).join(
      '\n',
    )
    const svg = draw(`c,n\n${rows}\n`, {}, 340)
    const ends = [...svg.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="end"[^>]*>([^<]+)</g)].map(
      ([, x, text]) => ({ x: Number(x), text }),
    )
    const names = Math.max(...ends.filter(({ text }) => /^r|…$/.test(text)).map(({ x }) => x))
    const numbers = ends.filter(({ text }) => text.startsWith('-'))
    expect(numbers.length).toBe(14)
    for (const { x, text } of numbers) expect(x - text.length * 7.2).toBeGreaterThan(names)
  })

  it('writes small numbers in full beside large ones', () => {
    expect(draw('c,n\na,9999\nb,25000\n')).toContain('>9,999<')
  })

  it('explains what dots need', () => {
    expect(() => chart('a,b\nx,1\n', { kind: 'scatter' })).toThrow('two columns of numbers')
  })
})

describe('JSON tools', () => {
  const json = (text: string, name = 'x.json') => new File([text], name)

  it('gives a path that works as it is pasted', async () => {
    const at = (text: string, place: number[]) =>
      runData('treeValue', { id: text, file: json(text), at: place })
    expect((await at('[{"q":1}]', [0, 0])).path).toBe('data[0].q')
    expect((await at('{"a b":1}', [0])).path).toBe('data["a b"]')
    expect((await at('{"a":1}', [0])).path).toBe('data.a')
  })

  it('warns about repeated keys when browsing and comparing', async () => {
    expect((await runData('treeRoot', { id: 'r', file: json('{"x":1,"x":2}') })).note).toContain(
      '"x" is repeated',
    )
    const files = [json('{"a":1,"a":2}', 'a.json'), json('{"a":2}', 'b.json')]
    const made = await runData('compareJsonPreview', { files, options: { lists: 'match' } })
    expect(made.notes[0]).toMatch(/^a\.json: The key "a" is repeated/)
  })
})

describe('files Klyro makes up', () => {
  it('start with the mark Excel needs, and warn about formulas', async () => {
    const files = [csv('id,n\n1,é\n'), csv('id,n\n1,=1+1\n2,=2\n')]
    const [out] = await runData('compareTables', {
      files,
      options: { loose: false, showSame: false },
    })
    expect([...new Uint8Array(await out.file.slice(0, 3).arrayBuffer())]).toEqual([
      0xef, 0xbb, 0xbf,
    ])
    expect(out.warning).toContain('1 cell starts like a formula')
  })
})

describe('reading a table', () => {
  it('does not cut at decimal commas when something else separates as evenly', () => {
    expect(sniffDelimiter('Müller;12,50;3,10\nMeier;7,25;1,99\n')).toBe(';')
    expect(sniffDelimiter('Apfel;12,-;3,50\nBirne;7,-;1,99\n')).toBe(';')
    expect(sniffDelimiter('Weber, Ina;12,50;1\nMeier, Udo;7,25;2\n')).toBe(';')
    expect(sniffDelimiter('1,2,3\n4,5,6\n')).toBe(',')
    expect(sniffDelimiter('a,1,2,x;y\nb,3,4,z;w\n')).toBe(',')
    expect(sniffDelimiter('a,x;y\nb,z;w\n')).toBe(',')
  })

  it('takes one bad byte for damage, not for another encoding', () => {
    const bytes = new Uint8Array([...new TextEncoder().encode('Zürich, हिन्दी '), 0xff])
    expect(decodeText(bytes)).toMatchObject({
      text: 'Zürich, हिन्दी \uFFFD',
      encoding: 'utf-8',
      guessed: false,
    })
    expect(decodeText(bytes).note).toContain('1 character in the file is damaged')
  })

  it('does not need many accents to tell damage from another encoding', () => {
    const bytes = [...new TextEncoder().encode('Crème'), 0xff]
    expect(decodeText(new Uint8Array(bytes)).text).toBe('Crème\uFFFD')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes])).note).toContain('damaged')
    // Windows-1252 through and through
    expect(
      decodeText(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9, 0x2c, 0xfc, 0x62, 0x65, 0x72])).text,
    ).toBe('José,über')
  })

  it('tells of quotes that go wrong, without stopping', () => {
    expect(table('a,b\n"x"yz,1\n').notes[0]).toContain(
      '1 cell has text right after a closing quote',
    )
  })
})

describe('writing a table back', () => {
  const change: Change = {
    kind: 'dedupe',
    options: { columns: [], keep: 'first', loose: false, show: 'unique' },
  }

  it('keeps empty values in a table one column wide', () => {
    const text = writeTable([['n'], ['a'], [''], ['b'], ['']], { delimiter: ',', lineEnding: '\n' })
    expect(text).toBe('n\na\n""\nb\n""\n')
    expect(table(text).rows).toEqual([['a'], [''], ['b'], ['']])
  })

  it('keeps a row that is one empty cell, and blank lines as blank lines', async () => {
    const [out] = await runData('changeTable', {
      file: csv('a,b\n""\nx,1\n'),
      hasHeader: true,
      change,
    })
    expect(await out.file.text()).toBe('a,b\n""\nx,1\n')
    const style = { delimiter: ';', lineEnding: '\n' } as const
    const [other] = await runData('changeDelimiter', { file: csv('a,b\n""\n\nx,1\n'), style })
    expect(await other.file.text()).toBe('a;b\n""\n\nx;1\n')
  })

  it('keeps the line endings most rows have', async () => {
    for (const text of ['a,b\n"x\r\ny",1\nz,2\n', 'a,b\rx,1\r', 'a,b\r\n"x\ny",1\r\n']) {
      const [out] = await runData('changeTable', { file: csv(text), hasHeader: true, change })
      expect(await out.file.text()).toBe(text)
    }
  })
})

describe('the CSV tools', () => {
  it('sorts words after numbers instead of in between, and money by its amount', () => {
    const sorted = (cells: string[], descending = false) =>
      viewTable(
        { names: ['n'], rows: cells.map((cell) => [cell]), notes: [] },
        { search: '', filters: [], sort: { column: 'n', descending } },
      ).rows.map(([cell]) => cell)
    expect(sorted(['-1', 'unknown', '2.25', '-8', '2.5', ''])).toEqual([
      '-8',
      '-1',
      '2.25',
      '2.5',
      'unknown',
      '',
    ])
    expect(sorted(['$1,250', '$90', '600'])).toEqual(['$90', '600', '$1,250'])
  })

  it('compares money in filters', () => {
    const rows = ['$90', '$1,250', '600'].map((cell) => [cell])
    const left = (value: string) =>
      viewTable(
        { names: ['n'], rows, notes: [] },
        { search: '', filters: [{ column: 'n', test: 'more', value }] },
      ).rows
    expect(left('$500')).toEqual([['$1,250'], ['600']])
    expect(left('500')).toEqual([['$1,250'], ['600']])
  })

  it('never gives two parts one file name', () => {
    const parts = splitTable(table('c,n\nx (2),1\nx,2\n" x",3\nPune,4\npune,5\n'), {
      kind: 'value',
      column: 'c',
    })
    const names = parts.map(({ label }) => label.toLowerCase())
    expect(new Set(names).size).toBe(5)
    expect(() => splitTable(table('a,b\n'), { kind: 'rows', count: 5 })).toThrow('no rows to split')
  })

  it('does not empty words that may well be data', () => {
    const { rows } = cleanTable(table('a,b\nmissing,Nil\nNaN,none\n'), {
      columns: [],
      trim: false,
      squeeze: false,
      markers: true,
      letters: 'keep',
      dropRows: false,
      dropColumns: false,
      missing: 'keep',
      fill: '',
    })
    expect(rows).toEqual([
      ['missing', 'Nil'],
      ['', ''],
    ])
  })

  it('reports mixed line endings and stray quotes, and not a break inside a cell', async () => {
    const found = async (text: string) => {
      const made = await runData('validatePreview', { file: csv(text), hasHeader: true })
      return made.findings.map(({ line, problem }) => `${line}: ${problem}`)
    }
    expect(await found('a,b\r\n"x\ny",1\r\n')).toEqual([])
    expect((await found('a,b\r\nx,1\n'))[0]).toContain(
      'Lines end in different ways: Windows, Mac and Linux',
    )
    expect((await found('a,b\n5" pipe,1\n'))[0]).toContain('2: There is a quote inside a cell')
  })
})
