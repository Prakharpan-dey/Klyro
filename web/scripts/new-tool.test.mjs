import { describe, expect, it } from 'vitest'
import { nextCode, problemWith, toolFiles } from './new-tool.mjs'

describe('starting a new tool', () => {
  it('gives the next free code, by number and not by text', () => {
    expect(nextCode('pdf', ['PDF-09', 'PDF-79', 'IMG-90'])).toBe('PDF-80')
    expect(nextCode('pdf', ['PDF-99', 'PDF-100'])).toBe('PDF-101')
    expect(nextCode('data', ['PDF-09'])).toBe('DAT-01')
  })

  it('refuses an unknown section, a bad address and one in use', () => {
    expect(problemWith('music', 'mix', [])).toContain('not a section')
    expect(problemWith('pdf', 'PDF Mix', [])).toContain('cannot be an address')
    expect(problemWith('pdf', 'pdf-merge', ['pdf-merge'])).toContain('taken')
    expect(problemWith('pdf', 'section', [])).toContain('taken')
    expect(problemWith('pdf', 'pdf-mix', ['pdf-merge'])).toBeUndefined()
  })

  it('keeps a quote in the title from breaking the file', () => {
    const files = toolFiles({
      section: 'text',
      slug: 'whats-new',
      title: "What's new",
      code: 'TXT-01',
      group: 'Tools',
    })
    expect(files['meta.ts']).toContain("title: 'What\\'s new'")
    expect(files['Tool.tsx']).toContain('function WhatsNewTool()')
  })
})
