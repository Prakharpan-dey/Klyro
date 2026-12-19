import { describe, expect, it } from 'vitest'
import { cleanCuts, everyCuts, parseTime, parseTimes, partsOf } from './time'
import { formatStamp } from './types'

describe('parseTime', () => {
  it('reads seconds, minutes and hours', () => {
    expect(parseTime('90')).toBe(90)
    expect(parseTime('1:30')).toBe(90)
    expect(parseTime('1:30.5')).toBe(90.5)
    expect(parseTime('1:02:03')).toBe(3723)
    expect(parseTime(' 0:05 ')).toBe(5)
  })

  it('refuses what it cannot read', () => {
    for (const bad of ['', 'abc', '1:75', '1::2', '-3', '1:2:3:4', '1.2.3']) {
      expect(parseTime(bad), bad).toBeNaN()
    }
  })
})

describe('parseTimes', () => {
  it('splits on commas, spaces and lines, sorts and drops repeats', () => {
    expect(parseTimes('1:00, 0:30\n0:30 2:00; nope')).toEqual({
      times: [30, 60, 120],
      bad: ['nope'],
    })
  })
})

describe('cut points', () => {
  it('cuts every N seconds without a sliver at the end', () => {
    expect(everyCuts(10, 3)).toEqual([3, 6, 9])
    expect(everyCuts(9, 3)).toEqual([3, 6])
    expect(everyCuts(9.05, 3)).toEqual([3, 6])
    expect(everyCuts(10, 0)).toEqual([])
  })

  it('drops points outside the clip or too close together', () => {
    expect(cleanCuts([5, -1, 0, 4.95, 2, 20, 9.99], 10)).toEqual([2, 4.95])
  })

  it('turns cuts into parts', () => {
    expect(partsOf([2, 5], 10)).toEqual([
      { start: 0, end: 2 },
      { start: 2, end: 5 },
      { start: 5, end: 10 },
    ])
    expect(partsOf([], 4)).toEqual([{ start: 0, end: 4 }])
  })
})

describe('formatStamp', () => {
  it('shows tenths, and hours only when there are some', () => {
    expect(formatStamp(0)).toBe('0:00.0')
    expect(formatStamp(65.27)).toBe('1:05.3')
    expect(formatStamp(59.96)).toBe('1:00.0')
    expect(formatStamp(3723.4)).toBe('1:02:03.4')
    expect(formatStamp(-1)).toBe('0:00.0')
  })
})
