/**
 * Starts a new tool: npm run new-tool -- <section> <slug> ["Title"]
 *
 * Writes meta.ts, seo.ts and Tool.tsx with the next free code. The search copy
 * is left as short placeholders on purpose: the tests refuse it until it is
 * written, so an unfinished tool cannot ship.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** What codes start with, for a section that has no tools yet to copy from. */
const PREFIXES = {
  pdf: 'PDF',
  image: 'IMG',
  video: 'VID',
  audio: 'AUD',
  files: 'FIL',
  data: 'DAT',
  dev: 'DEV',
  text: 'TXT',
  design: 'DES',
  calc: 'CAL',
  business: 'BIZ',
  social: 'SOC',
}
const ACCEPTS = {
  pdf: 'PDF_ACCEPT',
  image: 'IMAGE_ACCEPT',
  video: 'VIDEO_ACCEPT',
  audio: 'AUDIO_ACCEPT',
}

/** One past the highest number in use, so a code is never given out twice. */
export function nextCode(section, codes) {
  const prefix = PREFIXES[section]
  const used = codes
    .filter((code) => code.startsWith(`${prefix}-`))
    .map((code) => Number(code.slice(prefix.length + 1)))
  return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(2, '0')}`
}

/** Why a tool cannot be made, or undefined when it can. */
export function problemWith(section, slug, slugs) {
  if (!PREFIXES[section]) {
    return `"${section}" is not a section. Pick one of: ${Object.keys(PREFIXES).join(', ')}`
  }
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug)) {
    return `"${slug}" cannot be an address. Use lower-case words joined by dashes, like pdf-merge`
  }
  // section pages live at /tools/section/<id>
  if (slug === 'section' || slugs.includes(slug)) return `"${slug}" is already taken`
}

/** The three files of a tool that takes files and does nothing with them yet. */
export function toolFiles({ section, slug, title, code, group }) {
  const accept = ACCEPTS[section] ?? 'ANY_ACCEPT'
  const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  const name = slug.replace(/(^|-)(\w)/g, (_, __, letter) => letter.toUpperCase())
  return {
    'meta.ts': `import { ${accept}, type ToolMeta } from '@/tools/types'

export const meta: ToolMeta = {
  slug: '${slug}',
  code: '${code}',
  title: ${quote(title)},
  summary: 'TODO: one sentence for the side rail and search.',
  category: '${section}',
  group: ${quote(group)},
  accept: ${accept},
  multiple: true,
}
`,
    'seo.ts': `import type { ToolSeo } from '@/tools/types'

export const seo: ToolSeo = {
  title: ${quote(`${title} | Klyro`)},
  description: 'TODO: 70 to 160 characters',
  about: 'TODO: at least 36 words on when to use this and what runs locally.',
}
`,
    'Tool.tsx': `import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { meta } from './meta'

export default function ${name}Tool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()

  const run = () =>
    job.run((progress) =>
      eachFile(files.list, async (file, i) => {
        progress(i, files.list.length, file.name)
        // TODO: call the operation in src/ops/ here
        return { file, sourceName: file.name, sourceSize: file.size }
      }),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="RUN"
      onRun={run}
      settings={
        <Field label="What this does">
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">TODO: explain it.</p>
        </Field>
      }
    />
  )
}
`,
  }
}

function main([section, slug, ...words]) {
  const web = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const root = join(web, 'src/tools')
  const existing = readdirSync(root, { recursive: true })
    .map((path) => String(path).replaceAll('\\', '/'))
    .filter((path) => path.endsWith('/meta.ts'))
    .map((path) => {
      const meta = readFileSync(join(root, path), 'utf8')
      return {
        section: path.split('/')[0],
        slug: path.split('/')[1],
        code: /code: '([^']+)'/.exec(meta)?.[1] ?? '',
        group: /group: '([^']+)'/.exec(meta)?.[1],
      }
    })

  if (!section || !slug) throw new Error('Usage: npm run new-tool -- <section> <slug> ["Title"]')
  const problem = problemWith(
    section,
    slug,
    existing.map((tool) => tool.slug),
  )
  if (problem) throw new Error(problem)
  const dir = join(root, section, slug)
  if (existsSync(dir)) throw new Error(`${relative(web, dir)} already exists`)

  const title = words.join(' ') || slug.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  const code = nextCode(
    section,
    existing.map((tool) => tool.code),
  )
  const group = existing.find((tool) => tool.section === section)?.group ?? 'Tools'
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(toolFiles({ section, slug, title, code, group }))) {
    writeFileSync(join(dir, name), text)
  }
  console.log(`${code} made in ${relative(web, dir)}. Search it for TODO, then run npm test.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
