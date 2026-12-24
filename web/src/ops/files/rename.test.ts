import { describe, expect, it } from 'vitest'
import { dateParts, renameAll, safeName, splitName, type RenameRules } from './rename'

const usual: RenameRules = {
  pattern: '{name}',
  find: '',
  replace: '',
  nameCase: 'same',
  lowerEnding: false,
  from: 1,
  digits: 2,
  order: 'given',
}
const names = (list: string[], rules: Partial<RenameRules>) =>
  renameAll(
    list.map((name, i) => ({ name, lastModified: (list.length - i) * 1000 })),
    { ...usual, ...rules },
  ).map(({ name }) => name)

describe('renameAll', () => {
  it('counts in the order asked for', () => {
    const list = ['img10.JPG', 'img2.JPG', 'img1.JPG']
    expect(names(list, { pattern: 'a-{n}' })).toEqual(['a-01.JPG', 'a-02.JPG', 'a-03.JPG'])
    expect(
      names(list, { pattern: '{n} {name}', order: 'name', lowerEnding: true, from: 9 }),
    ).toEqual(['09 img1.jpg', '10 img2.jpg', '11 img10.jpg'])
    expect(names(list, { order: 'date' })).toEqual(['img1.JPG', 'img2.JPG', 'img10.JPG'])
  })
  it('replaces words as they are written, and changes capitals', () => {
    expect(names(['a.b (1).txt'], { find: '.b (1)', replace: '$&' })).toEqual(['a$&.txt'])
    expect(names(["don't stop_now.txt"], { nameCase: 'title' })).toEqual(["Don't Stop_Now.txt"])
    expect(names(['ÉCOLE.txt'], { nameCase: 'lower' })).toEqual(['école.txt'])
  })
  it('knows an ending from the rest of a name', () => {
    expect(splitName('Mr. Smith')).toEqual(['Mr. Smith', ''])
    expect(splitName('Report v1.2 final')).toEqual(['Report v1.2 final', ''])
    expect(splitName('version 1.2')).toEqual(['version 1.2', ''])
    expect(splitName('a.tar.gz')).toEqual(['a', '.tar.gz'])
    expect(names(['Mr. Smith', 'Mr. Smith'], {})).toEqual(['Mr. Smith', 'Mr. Smith (2)'])
    expect(splitName('film.7z.001')).toEqual(['film.7z', '.001'])
    expect(splitName('x.MP3')).toEqual(['x', '.MP3'])
    expect(names([`1. ${'नमस्ते दुनिया '.repeat(20).trim()}`], { lowerEnding: true })[0]).toMatch(
      /^1\. न/,
    )
  })
  it('never gives two files one name', () => {
    expect(names(['a.txt', 'b.txt', 'c.TXT'], { pattern: 'x' })).toEqual([
      'x.txt',
      'x (2).txt',
      'x (3).TXT',
    ])
  })
  it('keeps to names that can be names', () => {
    expect(names(['.env'], {})).toEqual(['.env'])
    expect(names(['a.txt'], { pattern: 'x/..\\{name}:?' })).toEqual(['x-..-a--.txt'])
    expect(names(['{n}.txt'], {})).toEqual(['{n}.txt'])
    const long = names([`${'न'.repeat(300)}.txt`], {})[0]
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(240)
    expect(long).toMatch(/^न+\.txt$/)
    expect(safeName('con')).toBe('con_')
    expect(safeName('   ')).toBe('_')
    expect(safeName('a. . ')).toBe('a')
  })
})

it('writes dates that sort', () => {
  expect(dateParts(new Date(2026, 0, 5, 7, 8, 9).getTime())).toEqual({
    date: '2026-01-05',
    time: '07.08.09',
  })
})
