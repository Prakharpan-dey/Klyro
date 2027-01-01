import { describe, expect, it } from 'vitest'
import { linkNumber, linkSize } from './linkSetting'

describe('settings in a link', () => {
  it('takes a number within bounds', () => {
    expect(linkNumber('?kb=50', 'kb', [5, 100_000])).toBe('50')
    expect(linkNumber('?a=1&mb=2.5', 'mb', [0.2, 1000])).toBe('2.5')
    expect(linkNumber('?kb=050', 'kb', [5, 100_000])).toBe('50')
  })

  it.each([
    '',
    '?kb=',
    '?kb=-5',
    '?kb=abc',
    '?kb=99999999',
    '?kb=1e3',
    '?kb=0x10',
    '?kb=4',
    '?mb=50',
    '?kb=5%200',
  ])('leaves the usual setting for %s', (search) => {
    expect(linkNumber(search, 'kb', [5, 100_000])).toBeUndefined()
  })

  it('takes two sides, or neither', () => {
    expect(linkSize('?cm=3.5x4.5')).toEqual({ width: '3.5', height: '4.5' })
    for (const bad of [
      '',
      '?cm=3.5',
      '?cm=3.5x',
      '?cm=x4',
      '?cm=0x0',
      '?cm=1x2x3',
      '?cm=3.5x-4',
      '?cm=900x900',
    ])
      expect(linkSize(bad)).toBeUndefined()
  })
})
