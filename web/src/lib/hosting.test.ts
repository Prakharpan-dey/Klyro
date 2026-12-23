import { describe, expect, it } from 'vitest'
import rules from '../../../amplify-rules.json'
import { sections, tools } from '@/tools/registry'

/**
 * What the host does with an address, going by its rules. The first rule that
 * fits decides. When the file it points to is not there, the host adds a slash
 * and sends the browser round again, which is how a link such as
 * /tools/pdf-merge/ once went round for ever.
 */

const pages = new Set([
  '/index.html',
  '/console.html',
  '/privacy.html',
  ...tools.map(({ slug }) => `/tools/${slug}.html`),
  ...sections.map(({ id }) => `/tools/section/${id}.html`),
])

function fits(source: string, path: string): string[] | undefined {
  const regex = /^<\/(.*)\/>$/.exec(source)?.[1]
  const pattern = regex
    ? new RegExp(regex)
    : new RegExp(
        `^${source
          .split('<*>')
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('(.*)')}$`,
      )
  return pattern.exec(path)?.slice(1)
}

/** The file an address ends up at, or what goes wrong. */
function served(path: string, list = rules): string {
  for (let i = 0; i < 5; i++) {
    const rule = list.find(({ source }) => fits(source, path))
    if (!rule) return 'not found'
    const [rest = ''] = fits(rule.source, path)!
    const file = rule.target.replace('<*>', rest)
    if (pages.has(file)) return file
    path += '/'
  }
  return 'round and round'
}

describe('addresses on the host', () => {
  it('opens every tool and section on its own page', () => {
    for (const { slug } of tools) expect(served(`/tools/${slug}`)).toBe(`/tools/${slug}.html`)
    for (const { id } of sections) {
      expect(served(`/tools/section/${id}`)).toBe(`/tools/section/${id}.html`)
    }
  })

  it.each([
    '/tools/',
    '/tools/pdf-merge/',
    '/tools/pdf-merge//',
    '/tools//pdf-merge',
    '/tools/PDF-Merge',
    '/tools/section/dev/',
    '/tools/section/',
    '/console/',
    '/privacy/',
    // the app says "not found" for these
    '/tools/no-such-tool',
    '/tools/section/nope',
    '/nowhere',
  ])('hands %s to the app', (path) => expect(served(path)).toBe('/index.html'))

  // stand-ins for what a build holds; the names change with every one
  it('leaves files alone', () => {
    for (const path of ['/assets/index-abc.js', '/sitemap.xml', '/ocr/lang/eng.traineddata.gz']) {
      expect(served(path)).toBe('not found')
    }
  })

  it('would notice the old rules', () => {
    expect(served('/tools/pdf-merge/', rules.slice(1))).toBe('round and round')
    expect(served('/tools/no-such-tool', rules.slice(1))).toBe('round and round')
  })
})
