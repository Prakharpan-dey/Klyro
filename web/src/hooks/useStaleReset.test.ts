import { describe, expect, it } from 'vitest'
import { isSame } from './useStaleReset'

describe('isSame', () => {
  it('goes by content for plain settings', () => {
    expect(isSame({ top: 1 }, { top: 1 })).toBe(true)
    expect(isSame({ top: 1 }, { top: 2 })).toBe(false)
    expect(isSame(undefined, undefined)).toBe(true)
    expect(isSame('a', undefined)).toBe(false)
  })

  it('never takes two files, or two maps, for the same', () => {
    expect(isSame(new File(['a'], 'a.png'), new File(['b'], 'a.png'))).toBe(false)
    expect(isSame(new Map([[1, 1]]), new Map([[1, 2]]))).toBe(false)
  })
})
