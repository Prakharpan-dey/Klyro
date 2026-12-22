import { describe, expect, it } from 'vitest'
import { runData } from './run'
import { readHead } from './source'
import type { Change } from './table/change'

// there are no workers in Node, so these take the same path a browser without them would

const options = { shape: 'objects', hasHeader: true, typed: true, indent: 0 } as const
const convert = (content: BlobPart, name = 'people.csv') =>
  runData('csvToJson', { file: new File([content], name), options })

describe('csvToJson job', () => {
  it('finds the separator, names the file and counts what it did', async () => {
    const [out] = await convert('id;name\n1;Asha\n2;José\n')
    expect(out.file.name).toBe('people.json')
    expect(await out.file.text()).toBe('[{"id":1,"name":"Asha"},{"id":2,"name":"José"}]\n')
    expect(out).toMatchObject({ note: '2 rows · 2 columns', warning: undefined })
  })

  it('says when the encoding was a guess', async () => {
    const [out] = await convert(new Uint8Array([0x61, 0x0a, 0xe9, 0x0a]))
    expect(await out.file.text()).toBe('[{"a":"é"}]\n')
    expect(out.warning).toContain('Windows-1252')
  })

  it('turns away files that are not text, with a reason', async () => {
    await expect(convert(new Uint8Array([0x50, 0x4b, 3, 4, 0]))).rejects.toThrow('workbook')
    await expect(convert(new Uint8Array([0x61, 0, 0, 1]))).rejects.toThrow('not a text file')
    await expect(convert('')).rejects.toThrow('nothing in this file')
  })

  it('does not start once stopped', async () => {
    const stopped = AbortSignal.abort()
    const file = new File(['a\n1\n'], 'a.csv')
    await expect(runData('csvToJson', { file, options }, stopped)).rejects.toThrow()
  })
})

describe('readHead', () => {
  it('reads only the start of a large file, whatever character it stops in', async () => {
    // three bytes each, and 256 KB is not a multiple of three
    const head = await readHead(new File(['न'.repeat(200_000)], 'big.txt'))
    expect(head).toMatchObject({ partial: true, encoding: 'utf-8', guessed: false })
    expect(head.text).toBe('न'.repeat(Math.floor((256 * 1024) / 3)))
    expect((await readHead(new File(['a,b'], 'a.csv'))).partial).toBe(false)
  })
})

describe('converting between tables', () => {
  const style = { delimiter: ',' } as const
  const text = 'code,price,name\r\n007,1.50,"Asha, A"\r\n12345678901234567,2,José\r\n'

  it('takes CSV to Excel and back without changing a code', async () => {
    const [book] = await runData('csvToExcel', {
      files: [new File([text], 'a.csv')],
      hasHeader: true,
      name: 'a',
    })
    expect(book).toMatchObject({ note: '1 sheet · 2 rows', warning: undefined })
    const [back] = await runData('excelToCsv', { file: book.file, style })
    expect(back.file.name).toBe('a.csv')
    // 1.50 is a number now; Excel shows both decimals, the value is 1.5
    expect(await back.file.text()).toBe(text.replace('1.50', '1.5'))
  })

  it('puts several files in one workbook, and writes a file per sheet', async () => {
    const files = ['a.csv', 'a.csv', 'empty/2.csv'].map((name) => new File(['x\n1\n'], name))
    const [book] = await runData('csvToExcel', { files, hasHeader: true, name: 'workbook' })
    const sheets = await runData('excelPreview', { file: book.file })
    expect(sheets.map((s) => s.name)).toEqual(['a', 'a 2', 'empty 2'])
    const all = await runData('excelToCsv', { file: book.file, style })
    expect(all.map((o) => o.file.name)).toEqual([
      'workbook-a.csv',
      'workbook-a 2.csv',
      'workbook-empty 2.csv',
    ])
    const [one] = await runData('excelToCsv', { file: book.file, sheet: 1, style })
    expect(one.file.name).toBe('workbook.csv')
  })

  it('turns away what is not a workbook', async () => {
    const run = (content: BlobPart) =>
      runData('excelToCsv', { file: new File([content], 'x.xlsx'), style })
    await expect(run('a,b')).rejects.toThrow('not an Excel workbook')
    await expect(run(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow('old .xls')
  })

  it('takes JSON to CSV, warning about formulas', async () => {
    const file = new File(['{"a":"=1+1"}\n{"a":"é"}\n'], 'x.jsonl')
    const [out] = await runData('jsonToCsv', { file, lists: 'cell', style })
    expect(await out.file.text()).toBe('a\r\n=1+1\r\né\r\n')
    expect(out.warning).toContain('formula')
    const [safe] = await runData('jsonToCsv', {
      file,
      lists: 'cell',
      style: { ...style, safe: true },
    })
    expect(await safe.file.text()).toContain("'=1+1")
    expect(safe.warning).toBeUndefined()
  })

  it('says when JSON holds no records', async () => {
    const file = new File(['[]'], 'x.json')
    await expect(runData('jsonToCsv', { file, lists: 'cell', style })).rejects.toThrow('no records')
  })

  it('previews no more than the page shows, but counts it all', async () => {
    const file = new File(
      [JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ i })))],
      'x.json',
    )
    const made = await runData('jsonPreview', { file, lists: 'cell', style })
    expect(made).toMatchObject({ total: 5000, partial: true })
    expect(made.rows).toHaveLength(50)
  })

  it('changes the separator and nothing else', async () => {
    const file = new File([' a ;"x;y"\n\n;1,5\n'], 'x.csv')
    const [out] = await runData('changeDelimiter', {
      file,
      style: { delimiter: '\t', lineEnding: '\n' },
    })
    expect(out.file.name).toBe('x-converted.tsv')
    expect(await out.file.text()).toBe(' a \tx;y\n\n\t1,5\n')
  })
})

describe('changeTable job', () => {
  const change = {
    kind: 'dedupe',
    options: { columns: [], keep: 'first', loose: false, show: 'unique' },
  } satisfies Change
  const save = async (text: string, hasHeader = true) => {
    const file = new File([text], 'x.csv')
    const [out] = await runData('changeTable', { file, hasHeader, change })
    return { name: out.file.name, bytes: new Uint8Array(await out.file.arrayBuffer()) }
  }

  it('writes the file back the way it was written', async () => {
    const text = '\uFEFFa;b\n007;"x;y"\n'
    const { name, bytes } = await save(`${text}007;"x;y"\n`)
    expect(name).toBe('x-unique.csv')
    expect(bytes).toEqual(new TextEncoder().encode(text))
  })

  it('adds no names to a file that has none', async () => {
    const { bytes } = await save('1,2\r\n1,2\r\n', false)
    expect(new TextDecoder().decode(bytes)).toBe('1,2\r\n')
  })

  it('names a file of repeats for what it holds', async () => {
    const repeats: Change = { kind: 'dedupe', options: { ...change.options, show: 'repeats' } }
    const file = new File(['a\n1\n1\n2\n'], 'x.csv')
    const [out] = await runData('changeTable', { file, hasHeader: true, change: repeats })
    expect([out.file.name, await out.file.text()]).toEqual(['x-repeats.csv', 'a\n1\n1\n'])
  })

  it('previews any stretch of the rows', async () => {
    const file = new File([`n\n${Array.from({ length: 300 }, (_, i) => i).join('\n')}`], 'x.csv')
    const input = { file, hasHeader: true, change, from: 200, count: 100 }
    const made = await runData('changePreview', input)
    expect(made).toMatchObject({ columns: ['n'], before: 300, total: 300 })
    expect(made.rows.map(([n]) => n)).toEqual(
      Array.from({ length: 100 }, (_, i) => String(i + 200)),
    )
  })
})

describe('files in and out', () => {
  const csv = (text: string, name: string) => new File([text], name)

  it('merges into one file written like the first', async () => {
    const files = [csv('a;b\n1;2\n', 'x.csv'), csv('b,a\r\n4,3\r\n', 'y.csv')]
    const options = { kind: 'stack', by: 'names', addSource: false } as const
    const [out] = await runData('mergeTables', { files, hasHeader: true, options })
    expect([out.file.name, await out.file.text()]).toEqual(['merged.csv', 'a;b\n1;2\n3;4\n'])
  })

  it('names the file that cannot be read', async () => {
    const files = [csv('a\n1\n', 'x.csv'), csv('', 'y.csv')]
    const options = { kind: 'stack', by: 'names', addSource: false } as const
    await expect(runData('mergeTables', { files, hasHeader: true, options })).rejects.toThrow(
      'y.csv: ',
    )
  })

  it('puts the names at the top of every part', async () => {
    const file = csv('a\n1\n2\n3\n', 'x.csv')
    const options = { kind: 'rows', count: 2 } as const
    const out = await runData('splitTable', { file, hasHeader: true, options })
    expect(await Promise.all(out.map(async (o) => [o.file.name, await o.file.text()]))).toEqual([
      ['x-1.csv', 'a\n1\n2\n'],
      ['x-2.csv', 'a\n3\n'],
    ])
  })

  it('writes a report', async () => {
    const [out] = await runData('validateTable', {
      file: csv('a,b\n1\n', 'x.csv'),
      hasHeader: true,
    })
    expect(out).toMatchObject({ note: '1 problem' })
    expect(await out.file.text()).toBe(
      'line,problem\r\n2,"1 cell here, where the names have 2"\r\n',
    )
  })
})
