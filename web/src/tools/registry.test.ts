import { describe, expect, it } from 'vitest'
import { byCode, categoryLabel, homeGroups, sections, tools, toolGroups } from './registry'
import { SECTION_INFO } from './sections'

/**
 * The index is built from a fixed list of sections. A tool whose section is
 * missing from that list still exists, still has a page, and simply never
 * appears anywhere anyone can click — which is the kind of thing you discover
 * after launch rather than in a diff.
 */

describe('tool registry', () => {
  it('shows every tool somewhere in the index', () => {
    const shown = new Set(toolGroups.flatMap((section) => section.tools.map((t) => t.slug)))
    const missing = tools.filter((tool) => !shown.has(tool.slug)).map((tool) => tool.slug)
    expect(missing).toEqual([])
  })

  it('shows each heading once on the home page, with nothing lost', () => {
    const borrowed = homeGroups.map((g) => g.group).filter((name) => name.startsWith('Also in '))
    expect(new Set(borrowed).size).toBe(borrowed.length)
    expect(new Set(homeGroups.flatMap((g) => g.tools))).toEqual(new Set(tools))
    for (const g of homeGroups) expect(new Set(g.tools).size).toBe(g.tools.length)
  })

  it('files every tool under its own section', () => {
    for (const tool of tools) {
      const home = sections.find((s) => s.id === tool.category)
      expect(home?.tools, `${tool.slug} is not in ${tool.category}`).toContain(tool)
    }
  })

  it('only cross-lists a tool into sections that exist', () => {
    const known = new Set(SECTION_INFO.map((s) => s.id))
    for (const tool of tools) {
      for (const id of tool.alsoIn ?? []) expect(known.has(id), `${tool.slug} → ${id}`).toBe(true)
    }
  })

  it('has a label for every category', () => {
    for (const tool of tools) expect(categoryLabel[tool.category]).toBeTruthy()
  })

  it('keeps codes in number order past 99', () => {
    const codes = ['PDF-100', 'IMG-02', 'PDF-64', 'PDF-9', 'IMG-101'].map((code) => ({ code }))
    expect(codes.sort(byCode).map((c) => c.code)).toEqual([
      'IMG-02',
      'IMG-101',
      'PDF-9',
      'PDF-64',
      'PDF-100',
    ])
  })

  it('gives every tool its own code and slug', () => {
    const codes = tools.map((tool) => tool.code)
    expect(new Set(codes).size).toBe(codes.length)
    const slugs = tools.map((tool) => tool.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('gives every tool something to accept and something to say', () => {
    for (const tool of tools) {
      if (tool.input !== 'none') {
        expect(tool.accept.length, `${tool.slug} accepts nothing`).toBeGreaterThan(0)
      }
      expect(tool.summary.length, `${tool.slug} has no summary`).toBeGreaterThan(10)
    }
  })

  it('never uses the slug that section pages live under', () => {
    // /tools/section/<id> would otherwise sit underneath a tool's own page
    expect(tools.map((t) => t.slug)).not.toContain('section')
  })
})
