import { SECTION_INFO, type SectionInfo } from './sections'
import type { ToolCategory, ToolGroup, ToolMeta } from './types'

// Each tool folder, tools/<section>/<slug>/, registers itself with a meta.ts,
// a seo.ts and a Tool.tsx. Only the meta is read here, and up front: it is all
// the rail, the palette and the directory need. The other two are loaders.ts's,
// which a page fetches only when it shows a tool.
const metas = import.meta.glob<ToolMeta>('./*/*/meta.ts', { eager: true, import: 'meta' })

/** By letters, then by number: as plain text PDF-100 would land before PDF-64. */
export function byCode(a: Pick<ToolMeta, 'code'>, b: Pick<ToolMeta, 'code'>): number {
  return a.code.localeCompare(b.code, 'en', { numeric: true })
}

export const tools: ToolMeta[] = Object.values(metas).sort(byCode)

export function findTool(slug: string | undefined): ToolMeta | undefined {
  return tools.find((t) => t.slug === slug)
}

export interface Section extends SectionInfo {
  groups: { group: ToolGroup; tools: ToolMeta[] }[]
  /** every tool in the section, in group order */
  tools: ToolMeta[]
}

function inSection(tool: ToolMeta, id: ToolCategory): boolean {
  return tool.category === id || (tool.alsoIn?.includes(id) ?? false)
}

/** Sections that have at least one tool, each with its groups filled in. */
export const sections: Section[] = SECTION_INFO.map((info) => {
  const members = tools.filter((t) => inSection(t, info.id))
  // a tool listed here from another section sits under "Also in <its section>"
  const groupOf = (t: ToolMeta) =>
    t.category === info.id
      ? t.group
      : `Also in ${SECTION_INFO.find((s) => s.id === t.category)?.label ?? t.category}`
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
export const toolGroups: { section: Section; group: ToolGroup; tools: ToolMeta[] }[] =
  sections.flatMap((section) => section.groups.map((g) => ({ section, ...g })))

/**
 * The same headings for one flat grid, where sections are not named. There,
 * two sections' "Also in Video" groups would read as a repeat, so groups sharing a
 * "Also in ..." heading become one, placed where the last of them was. The section
 * is the tools' own, so "more" leads to where they live.
 */
export const homeGroups: typeof toolGroups = toolGroups.flatMap((entry, i) => {
  if (!entry.group.startsWith('Also in ')) return [entry]
  const same = toolGroups.filter((g) => g.group === entry.group)
  if (toolGroups.findLastIndex((g) => g.group === entry.group) !== i) return []
  const merged = [...new Set(same.flatMap((g) => g.tools))]
  return [{ ...entry, section: findSection(merged[0].category) ?? entry.section, tools: merged }]
})
