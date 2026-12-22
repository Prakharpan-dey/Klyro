import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { ToolCategory, ToolGroup, ToolMeta, ToolSeo } from './types'

export interface Tool extends ToolMeta {
  Component: LazyExoticComponent<ComponentType>
}

// Each tool folder, tools/<section>/<slug>/, registers itself with a meta.ts,
// a seo.ts and a Tool.tsx.
// Only the meta is eager: it is all the rail, the palette and the directory
// need. The search copy is read when a tool's own page opens.
const metas = import.meta.glob<ToolMeta>('./*/*/meta.ts', { eager: true, import: 'meta' })
const loaders = import.meta.glob<{ default: ComponentType }>('./*/*/Tool.tsx')
const seoLoaders = import.meta.glob<ToolSeo>('./*/*/seo.ts', { import: 'seo' })

/** By letters, then by number: as plain text PDF-100 would land before PDF-64. */
export function byCode(a: Pick<ToolMeta, 'code'>, b: Pick<ToolMeta, 'code'>): number {
  return a.code.localeCompare(b.code, 'en', { numeric: true })
}

export const tools: Tool[] = Object.entries(metas)
  .map(([path, meta]) => {
    const load = loaders[path.replace('meta.ts', 'Tool.tsx')]
    return { ...meta, Component: lazy(load) }
  })
  .sort(byCode)

export function findTool(slug: string | undefined): Tool | undefined {
  return tools.find((t) => t.slug === slug)
}

/** The tool's search-result copy, fetched on demand. */
export async function loadSeo(slug: string): Promise<ToolSeo | undefined> {
  const section = findTool(slug)?.category
  const load = seoLoaders[`./${section}/${slug}/seo.ts`]
  return load ? load() : undefined
}

export interface SectionInfo {
  id: ToolCategory
  label: string
  /** one line for the section's own page */
  blurb: string
  /** head term for the section page's title, e.g. "PDF tools" */
  term: string
  /** headings in the order they read best; any group not named here follows */
  groupOrder?: ToolGroup[]
}

/** Every section the toolkit can have, in the order it shows them. */
export const SECTION_INFO: SectionInfo[] = [
  {
    id: 'pdf',
    label: 'PDF',
    term: 'PDF tools',
    blurb: 'Merge, split, compress, convert, sign and edit PDFs.',
    groupOrder: ['Pages', 'Stamps', 'Optimise', 'Convert', 'Inspect', 'Secure'],
  },
  {
    id: 'image',
    label: 'Image',
    term: 'Image tools',
    blurb: 'Edit, adjust, combine, convert and compress photos.',
    groupOrder: ['Optimise', 'Edit', 'Adjust', 'Combine', 'Animate', 'Make'],
  },
  {
    id: 'video',
    label: 'Video',
    term: 'Video tools',
    blurb: 'Trim, compress, convert and resize clips.',
  },
  {
    id: 'audio',
    label: 'Audio',
    term: 'Audio tools',
    blurb: 'Convert, cut, join and tidy up sound files.',
  },
  {
    id: 'files',
    label: 'Files',
    term: 'File tools',
    blurb: 'Zip, hash, encrypt and split any file.',
  },
  {
    id: 'data',
    label: 'Data',
    term: 'Data tools',
    blurb: 'Convert, view and clean CSV, JSON and friends.',
  },
  {
    id: 'dev',
    label: 'Developer',
    term: 'Developer tools',
    blurb: 'Formatters, encoders and everyday helpers.',
  },
  { id: 'text', label: 'Text', term: 'Text tools', blurb: 'Count, clean, sort and reshape text.' },
  {
    id: 'design',
    label: 'Design',
    term: 'Design tools',
    blurb: 'Colours, gradients and small design helpers.',
  },
  {
    id: 'calc',
    label: 'Calculators',
    term: 'Calculators',
    blurb: 'Quick sums for money, time, units and health.',
  },
  {
    id: 'business',
    label: 'Business',
    term: 'Business tools',
    blurb: 'Invoices, quotes and office paperwork.',
  },
  {
    id: 'social',
    label: 'Social',
    term: 'Social media tools',
    blurb: 'Captions, sizes and helpers for posting.',
  },
]

export interface Section extends SectionInfo {
  groups: { group: ToolGroup; tools: Tool[] }[]
  /** every tool in the section, in group order */
  tools: Tool[]
}

function inSection(tool: Tool, id: ToolCategory): boolean {
  return tool.category === id || (tool.alsoIn?.includes(id) ?? false)
}

/** Sections that have at least one tool, each with its groups filled in. */
export const sections: Section[] = SECTION_INFO.map((info) => {
  const members = tools.filter((t) => inSection(t, info.id))
  // a tool listed here from another section sits under "From <its section>"
  const groupOf = (t: Tool) =>
    t.category === info.id
      ? t.group
      : `From ${SECTION_INFO.find((s) => s.id === t.category)?.label ?? t.category}`
  const names = [...(info.groupOrder ?? [])]
  for (const t of members) if (!names.includes(groupOf(t))) names.push(groupOf(t))
  const groups = names
    .map((group) => ({ group, tools: members.filter((t) => groupOf(t) === group) }))
    .filter((g) => g.tools.length > 0)
  return { ...info, groups, tools: groups.flatMap((g) => g.tools) }
}).filter((section) => section.tools.length > 0)

export function findSection(id: string | undefined): Section | undefined {
  return sections.find((s) => s.id === id)
}

export const categoryLabel = Object.fromEntries(SECTION_INFO.map((s) => [s.id, s.label])) as Record<
  ToolCategory,
  string
>

/** Every heading across every section, in display order. */
export const toolGroups: { section: Section; group: ToolGroup; tools: Tool[] }[] = sections.flatMap(
  (section) => section.groups.map((g) => ({ section, ...g })),
)

/**
 * The same headings for one flat grid, where sections are not named. There,
 * two sections' "From Video" groups would read as a repeat, so groups sharing a
 * "From ..." heading become one, placed where the last of them was. The section
 * is the tools' own, so "more" leads to where they live.
 */
export const homeGroups: typeof toolGroups = toolGroups.flatMap((entry, i) => {
  if (!entry.group.startsWith('From ')) return [entry]
  const same = toolGroups.filter((g) => g.group === entry.group)
  if (toolGroups.findLastIndex((g) => g.group === entry.group) !== i) return []
  const merged = [...new Set(same.flatMap((g) => g.tools))]
  return [{ ...entry, section: findSection(merged[0].category) ?? entry.section, tools: merged }]
})
