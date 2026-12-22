import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Where things go. With hundreds of tools the layout only stays readable if
 * every file is where the next person looks first, so the rules are checked
 * here rather than remembered.
 */

/** Every rule a set of files breaks; paths are relative to src/. */
function broken(files: Record<string, string>): string[] {
  const out: string[] = []
  for (const [path, source] of Object.entries(files)) {
    const parts = path.split('/')
    const imports = [...source.matchAll(/(?:from|import\(|import)\s*'([^']+)'/g)].map((m) =>
      m[1].startsWith('.')
        ? join(dirname(path), m[1]).replaceAll('\\', '/')
        : m[1].replace('@/', ''),
    )

    if (parts[0] === 'ops') {
      for (const to of imports) {
        if (
          /^(react|react-dom|react-router)(\/|$)/.test(to) ||
          /^(components|tools|hooks|pages)\//.test(to)
        ) {
          out.push(`${path}: operations stay free of the interface, but it imports ${to}`)
        }
      }
    }

    if (parts[0] === 'tools' && parts.length > 2) {
      const [, section, folder] = parts
      if (parts.length === 3) out.push(`${path}: belongs in a tool's folder or in _shared`)
      for (const to of imports) {
        const [root, toSection, toFolder] = to.split('/')
        if (root !== 'tools' || !toFolder) continue
        if (toFolder !== folder && toFolder !== '_shared') {
          out.push(`${path}: imports from another tool, ${toFolder}. Move the part to _shared`)
        } else if (toSection !== section) {
          out.push(`${path}: imports from another section, ${toSection}`)
        }
      }
      if (parts[3] === 'meta.ts') {
        const slug = /slug: '([^']+)'/.exec(source)?.[1]
        const category = /category: '([^']+)'/.exec(source)?.[1]
        if (slug !== folder) out.push(`${path}: the folder is ${folder} but the slug is ${slug}`)
        if (category !== section)
          out.push(`${path}: is in ${section} but its category is ${category}`)
      }
    }
  }
  return out
}

const src = dirname(fileURLToPath(import.meta.url))
const files = Object.fromEntries(
  readdirSync(src, { recursive: true })
    .map((path) => String(path).replaceAll('\\', '/'))
    .filter((path) => /\.tsx?$/.test(path))
    .map((path) => [path, readFileSync(join(src, path), 'utf8')]),
)

describe('folder layout', () => {
  it('follows its own rules', () => {
    expect(Object.keys(files).length).toBeGreaterThan(400)
    expect(broken(files)).toEqual([])
  })

  // each rule, seen failing: a check nobody has watched fail proves nothing
  it.each<[string, Record<string, string>, string]>([
    [
      'a slug that is not the folder',
      { 'tools/pdf/a/meta.ts': "slug: 'b', category: 'pdf'" },
      'the slug is b',
    ],
    [
      'a tool in the wrong section',
      { 'tools/pdf/a/meta.ts': "slug: 'a', category: 'image'" },
      'category is image',
    ],
    ['a loose file in a section', { 'tools/pdf/helper.ts': '' }, 'belongs in'],
    [
      'a tool using another by path',
      { 'tools/pdf/a/Tool.tsx': "import x from '../b/x'" },
      'another tool, b',
    ],
    [
      'a tool using another by alias',
      { 'tools/pdf/a/Tool.tsx': "import x from '@/tools/pdf/b/x'" },
      'another tool, b',
    ],
    [
      'parts shared across sections',
      { 'tools/pdf/a/Tool.tsx': "import x from '@/tools/audio/_shared/x'" },
      'another section',
    ],
    [
      'an operation using React',
      { 'ops/pdf/a.ts': "import { useState } from 'react'" },
      'imports react',
    ],
    [
      'an operation using a component',
      { 'ops/pdf/core/a.ts': "await import('../../../components/ui/x')" },
      'imports components/ui/x',
    ],
  ])('notices %s', (_, sample, message) => {
    expect(broken(sample).join()).toContain(message)
  })

  it('lets a tool use its own files and its section’s shared ones', () => {
    const fine =
      "import a from './part'\nimport b from '../_shared/b'\nimport c from '@/tools/types'"
    expect(broken({ 'tools/audio/a/Tool.tsx': fine })).toEqual([])
  })
})
