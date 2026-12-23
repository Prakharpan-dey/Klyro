import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse'
import { runData } from '../run'
import { readTable } from '../table/read'
import { SAMPLE_KINDS, sampleRows, type SampleColumn } from './sample'

const columns: SampleColumn[] = SAMPLE_KINDS.map(({ value, name }) => ({ kind: value, name }))
const column = (kind: string, rows = 500) => {
  const at = columns.findIndex((each) => each.kind === kind)
  return sampleRows({ columns, rows, seed: 's' }).map((row) => {
    const cell = row[at]
    return cell !== null && typeof cell === 'object' && 'text' in cell ? cell.text : String(cell)
  })
}

describe('sampleRows', () => {
  it('gives the same rows for the same seed, and others for another', () => {
    const make = (seed: string, rows = 5) => JSON.stringify(sampleRows({ columns, rows, seed }))
    expect(make('a')).toBe(make('a'))
    expect(make('a')).not.toBe(make('b'))
    // the preview makes fewer rows and has to show the ones that will be saved
    expect(sampleRows({ columns, rows: 50, seed: 'a' }).slice(0, 5)).toEqual(
      sampleRows({ columns, rows: 5, seed: 'a' }),
    )
  })

  it('leaves the other columns alone when one is added', () => {
    const few = sampleRows({ columns: columns.slice(8, 10), rows: 20, seed: 'a' })
    const more = sampleRows({ columns: columns.slice(8, 12), rows: 20, seed: 'a' })
    expect(more.map((row) => row.slice(0, 2))).toEqual(few)
  })

  it('makes values of the right form that belong to nobody', () => {
    for (const mail of column('email')) expect(mail).toMatch(/^[a-z]+\.[a-z]+\d+@example\.com$/)
    expect(new Set(column('email')).size).toBe(500)
    for (const phone of column('phone')) expect(phone).toMatch(/^\+1 \d{3}-555-01\d\d$/)
    for (const id of column('uuid'))
      expect(id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
    for (const day of column('date')) expect(new Date(day).toISOString().slice(0, 10)).toBe(day)
    for (const amount of column('amount')) expect(amount).toMatch(/^\d{1,4}\.\d\d$/)
  })

  it('keeps a name and its email, and a city and its country, together', () => {
    const [first, last, mail, city, country] = ['first', 'last', 'email', 'city', 'country'].map(
      (kind) => column(kind, 200),
    )
    const ascii = (text: string) =>
      text
        .normalize('NFD')
        .replace(/[^A-Za-z]/g, '')
        .toLowerCase()
    mail.forEach((each, i) => {
      if (/^[\x20-\x7e]*$/.test(first[i] + last[i]))
        expect(each).toBe(`${ascii(first[i])}.${ascii(last[i])}${i + 1}@example.com`)
    })
    city.forEach((each, i) => each === 'Osaka' && expect(country[i]).toBe('Japan'))
  })

  it('writes the same rows in each format', async () => {
    const options = { columns, rows: 30, seed: 'x' }
    const text = async (format: 'csv' | 'json' | 'lines') => {
      const [out] = await runData('sampleData', { options, format })
      return out.file.text()
    }
    const records = JSON.parse(await text('json'))
    expect(
      (await text('lines'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual(records)
    const { rows } = readTable(await text('csv'), ',')
    expect(rows).toHaveLength(31)
    expect(Object.values(records[4]).map(String)).toEqual(
      rows[5].map((cell) => String(parseNumber(cell))),
    )
  })
})

/** JSON drops the last zero of 1.50 when JavaScript reads it. */
function parseNumber(cell: string): string | number {
  try {
    const { value } = parseJson(cell)
    return value !== null && typeof value === 'object' && 'kind' in value && value.kind === 'number'
      ? Number(value.text)
      : cell
  } catch {
    return cell
  }
}
