import { describe, expect, it } from 'vitest'
import { amount, moment } from './amount'
import { compareTables, guessKey, type CompareOptions } from './compare'
import { nameColumns } from './header'
import { kindOf, profileTable } from './profile'
import { readTable } from './read'

const table = (text: string) => nameColumns(readTable(text, ','), true)

describe('reading amounts and dates', () => {
  it('takes money, percentages and grouped numbers', () => {
    expect(['$1,250.50', '₹90', '-€3', '12%', '5 €', ' 7 '].map(amount)).toEqual([
      1250.5, 90, -3, 12, 5, 7,
    ])
    expect(['', '$', '12a', '1-2', '007x'].map(amount)).toEqual(Array(5).fill(undefined))
  })

  it('takes only dates that exist', () => {
    expect(moment('2026-12-22')).toBe(Date.UTC(2026, 11, 22))
    expect(moment('2026-12-22 14:30')).toBe(Date.UTC(2026, 11, 22, 14, 30))
    expect(['2026-02-30', '2026-13-01', '22/12/2026', '2026-01-01 25:00'].map(moment)).toEqual(
      Array(4).fill(undefined),
    )
  })

  it('calls a column by a kind only when every filled cell agrees', () => {
    expect(kindOf(['1', '', '$2'])).toBe('number')
    expect(kindOf(['2026-01-05', '2026-01-06'])).toBe('date')
    expect(kindOf(['yes', 'No'])).toBe('true/false')
    expect(kindOf(['1', '2026-01-05'])).toBe('text')
    expect(kindOf(['', ' '])).toBe('empty')
  })
})

describe('profileTable', () => {
  it('sums up each column', () => {
    const [price, day, name, none] = profileTable(
      table(
        'price,day,name,none\n$10,2026-02-01,b,\n0.1,2025-12-31,A,\n0.2,,b,\n"1,000",2026-01-01,,\n',
      ),
    )
    expect(price).toEqual({
      name: 'price',
      kind: 'number',
      filled: 4,
      missing: 0,
      unique: 4,
      smallest: '0.1',
      largest: '1,000',
      total: 1010.3,
      average: 252.575,
      middle: 5.1,
      common: undefined,
    })
    expect(day).toMatchObject({
      kind: 'date',
      missing: 1,
      smallest: '2025-12-31',
      largest: '2026-02-01',
    })
    expect(name).toMatchObject({
      kind: 'text',
      smallest: 'A',
      largest: 'b',
      common: { value: 'b', count: 2 },
    })
    expect(none).toMatchObject({ kind: 'empty', filled: 0, missing: 4, smallest: '' })
  })
})

describe('compareTables', () => {
  const before = table('id,name,city\n1,Asha,Pune\n2,Ben,Goa\n3,Cy,\n')
  const after = table('city,id,name\nGoa,2,Ben\nPune,1,Asha R\nAgra,4,Dee\n')
  const base: CompareOptions = { keys: ['id'], loose: false, showSame: false }

  it('matches rows by key wherever they are, and columns by name', () => {
    const made = compareTables(before, after, base)
    expect(made.names).toEqual(['change', 'id', 'name', 'city'])
    expect(made.rows).toEqual([
      ['changed', '1', 'Asha → Asha R', 'Pune'],
      ['added', '4', 'Dee', 'Agra'],
      ['removed', '3', 'Cy', ''],
    ])
    expect(made).toMatchObject({ added: 1, removed: 1, changed: 1, same: 1, notes: [] })
    expect(compareTables(before, after, { ...base, showSame: true }).rows).toHaveLength(4)
  })

  it('compares whole rows when there is no key', () => {
    const made = compareTables(before, after, { ...base, keys: [] })
    expect(made).toMatchObject({ added: 2, removed: 2, changed: 0, same: 1 })
  })

  it('pairs repeated keys in order and says so', () => {
    const made = compareTables(table('k,v\na,1\na,2\n'), table('k,v\na,1\na,3\na,4\n'), {
      ...base,
      keys: ['k'],
    })
    expect(made).toMatchObject({ same: 1, changed: 1, added: 1, removed: 0 })
    expect(made.notes[0]).toContain('k is not different in every row')
  })

  it('can ignore capitals, and names columns only one file has', () => {
    const made = compareTables(table('id,n,x\n1,ASHA ,9\n'), table('id,n,y\n1,asha,8\n'), {
      ...base,
      loose: true,
    })
    expect(made).toMatchObject({ same: 1, changed: 0 })
    expect(made.notes).toEqual(['Only the first file has: x.', 'Only the second file has: y.'])
    expect(() => compareTables(table('a\n1\n'), table('b\n1\n'), { ...base, keys: [] })).toThrow(
      'in common',
    )
  })

  it('guesses a key only where every value is there and different', () => {
    expect(guessKey(before, after)).toEqual(['id'])
    expect(guessKey(table('a,b\n1,x\n1,y\n'), table('a,b\n1,x\n2,y\n'))).toEqual(['b'])
    expect(guessKey(table('a\n1\n1\n'), table('a\n1\n'))).toEqual([])
  })
})
