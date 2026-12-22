import { describe, expect, it } from 'vitest'
import { PAGE_SEO, sectionSeo, toolSeo } from './seo'
import { sections, tools } from '@/tools/registry'
import type { ToolSeo } from '@/tools/types'

/**
 * Search results truncate, and a title written past the limit is silently cut
 * mid-word in the one place a stranger decides whether to click. These are the
 * lengths Google actually renders, checked at build time rather than trusted.
 */
const TITLE_MAX = 60
const DESCRIPTION_MAX = 160

// the app loads these one at a time; the test wants them all up front
const seoFiles = import.meta.glob<ToolSeo>('../tools/*/*/seo.ts', { eager: true, import: 'seo' })
const slugOf = (path: string) => path.split('/')[3]
const bySlug = new Map(Object.entries(seoFiles).map(([path, seo]) => [slugOf(path), seo]))
const seoOf = (slug: string) => bySlug.get(slug)

describe('tool metadata for search', () => {
  it('gives every tool its own seo file', () => {
    const missing = tools.filter((t) => !seoOf(t.slug)).map((t) => t.slug)
    expect(missing).toEqual([])
  })

  it('has no seo file without a tool beside it', () => {
    const slugs = new Set(tools.map((t) => t.slug))
    const orphans = Object.keys(seoFiles)
      .map(slugOf)
      .filter((slug) => !slugs.has(slug))
    expect(orphans).toEqual([])
  })

  it('keeps titles and descriptions inside what a result will show', () => {
    for (const tool of tools) {
      const { title, description } = toolSeo(tool, seoOf(tool.slug))
      expect(
        title.length,
        `${tool.slug} title is ${title.length} chars: ${title}`,
      ).toBeLessThanOrEqual(TITLE_MAX)
      expect(
        description.length,
        `${tool.slug} description is ${description.length} chars`,
      ).toBeLessThanOrEqual(DESCRIPTION_MAX)
      expect(description.length, `${tool.slug} description is too thin`).toBeGreaterThan(70)
    }
  })

  it('gives every tool a distinct title, so results are told apart', () => {
    const titles = tools.map((t) => toolSeo(t, seoOf(t.slug)).title)
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('writes about copy long enough to be worth indexing', () => {
    for (const tool of tools) {
      const words = seoOf(tool.slug)?.about.split(/\s+/).length ?? 0
      expect(words, `${tool.slug} about is ${words} words`).toBeGreaterThan(35)
    }
  })

  it('holds the static pages to the same limits', () => {
    for (const [path, seo] of Object.entries(PAGE_SEO)) {
      expect(seo.title.length, `${path} title`).toBeLessThanOrEqual(TITLE_MAX)
      expect(seo.description.length, `${path} description`).toBeLessThanOrEqual(DESCRIPTION_MAX)
      expect(seo.path).toBe(path)
    }
  })

  it('holds every section page to the same limits', () => {
    for (const section of sections) {
      const seo = sectionSeo(section)
      expect(seo.title.length, `${section.id} title: ${seo.title}`).toBeLessThanOrEqual(TITLE_MAX)
      expect(seo.description.length, `${section.id} description`).toBeLessThanOrEqual(
        DESCRIPTION_MAX,
      )
      expect(seo.description.length, `${section.id} description`).toBeGreaterThan(70)
    }
  })
})
