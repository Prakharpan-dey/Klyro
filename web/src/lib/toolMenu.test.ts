import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sections, tools } from '@/tools/registry'
import { forgetPins, getPins, MOST_PINS, onPins, togglePin } from './pins'
import { findSections, menuGroups, placeOf, rankTools } from './toolMenu'

describe('the tool menu', () => {
  it('stands at every tool, in its own section and group', () => {
    for (const tool of tools) {
      const { section, group } = placeOf(`/tools/${tool.slug}`)
      const shown = sections.find(({ id }) => id === section)!
      const open = menuGroups(shown).find(({ name }) => name === group)
      expect(open?.tools, tool.slug).toContain(tool)
    }
  })

  it('knows sections, and other pages by having no place', () => {
    expect(placeOf('/tools/section/dev')).toEqual({ section: 'dev', group: undefined })
    // small enough to stand open
    expect(placeOf('/tools/section/files')).toEqual({ section: 'files', group: 'Files' })
    for (const path of ['/console', '/privacy', '/tools/section/nope', '/tools/nope', '/']) {
      expect(placeOf(path).section, path).toBeUndefined()
    }
  })

  it('shows every tool of a section once, and what it borrows in one group at the end', () => {
    for (const section of sections) {
      const groups = menuGroups(section)
      const all = groups.flatMap((group) => group.tools)
      expect(new Set(all)).toEqual(new Set(section.tools))
      expect(all).toHaveLength(section.tools.length)
      const borrowed = section.tools.filter(({ category }) => category !== section.id)
      const last = groups.at(-1)!
      expect(last.name === 'From other sections').toBe(borrowed.length > 0)
      if (borrowed.length) expect(new Set(last.tools)).toEqual(new Set(borrowed))
    }
  })

  it('puts the best match first', () => {
    expect(rankTools('jwt')[0].slug).toBe('jwt-decoder')
    expect(rankTools('csv to pdf')[0].slug).toBe('csv-to-pdf')
    expect(rankTools('zzzz')).toEqual([])
    expect(findSections('dev').map(({ id }) => id)).toEqual(['dev'])
    expect(findSections(' ')).toEqual([])
    for (const query of ['developer tools', 'Developer', 'dev']) {
      expect(
        findSections(query).map(({ id }) => id),
        query,
      ).toEqual(['dev'])
    }
    // when the words as typed find nothing
    expect(rankTools('merge pdfs')[0].slug).toBe('pdf-merge')
    expect(rankTools('merge pdf files')[0].slug).toBe('pdf-merge')
    expect(rankTools('encrypt my file')[0].slug).toBe('file-encrypt')
    expect(rankTools('please convert heic')[0].slug).toBe('heic-to-jpg')
    expect(rankTools('join mp3 files')[0].slug).toBe('audio-merge')
    expect(rankTools('protect pdf')[0].slug).toBe('pdf-encrypt')
    expect(rankTools('unlock pdf')[0].slug).toBe('pdf-decrypt')
  })
})

describe('pins', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    forgetPins()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })
  })

  it('come back after a reload, and leave nothing behind when the last one goes', () => {
    togglePin('pdf-merge')
    togglePin('base64')
    forgetPins()
    expect(getPins()).toEqual(['pdf-merge', 'base64'])
    togglePin('pdf-merge')
    togglePin('base64')
    expect(store.size).toBe(0)
  })

  it('stop at the most there can be, and make room again', () => {
    const some = tools.slice(0, MOST_PINS + 1).map(({ slug }) => slug)
    expect(some.map((slug) => togglePin(slug))).toEqual([...Array(MOST_PINS).fill(true), false])
    togglePin(some[0])
    expect(togglePin(some[MOST_PINS])).toBe(true)
    // tools that are gone make room
    expect(togglePin('new', (slug) => slug === some[1])).toBe(true)
    expect(getPins()).toEqual([some[1], 'new'])
  })

  it('survive a stored value that makes no sense', () => {
    for (const bad of ['{', '5', 'null', '{"a":1}']) {
      store.set('klyro.pins', bad)
      forgetPins()
      expect(getPins(), bad).toEqual([])
    }
    store.set('klyro.pins', '["a","a",3,"b"]')
    forgetPins()
    expect(getPins()).toEqual(['a', 'b'])
  })

  it('work for the visit when nothing can be stored', () => {
    const no = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no })
    expect(togglePin('base64')).toBe(true)
    expect(getPins()).toEqual(['base64'])
  })

  it('tell whoever shows them, and forget what the old menu kept', () => {
    store.set('klyro.rail.open', '["pdf"]')
    const tell = vi.fn()
    const stop = onPins(tell)
    togglePin('base64')
    stop()
    togglePin('base64')
    expect(tell).toHaveBeenCalledTimes(1)
    expect(store.has('klyro.rail.open')).toBe(false)
  })
})
