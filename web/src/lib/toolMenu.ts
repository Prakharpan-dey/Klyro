import {
  categoryLabel,
  findSection,
  findTool,
  sections,
  tools,
  type Section,
} from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'
import { searchTool } from './toolSearch'

/** What the tool menu shows, worked out apart from how it looks. */

export interface MenuGroup {
  name: string
  tools: ToolMeta[]
}

const BORROWED = 'From other sections'

/** A section's groups, with what it borrows from others gathered in one at the end. */
export function menuGroups(section: Section): MenuGroup[] {
  const own: MenuGroup[] = []
  const borrowed: ToolMeta[] = []
  for (const { group, tools: list } of section.groups) {
    if (list[0].category === section.id) own.push({ name: group, tools: list })
    else borrowed.push(...list)
  }
  return borrowed.length ? [...own, { name: BORROWED, tools: borrowed }] : own
}

export interface MenuPlace {
  /** the section shown; none is the list of all of them */
  section?: string
  /** the group standing open in it */
  group?: string
}

/** Going into a section. With only a group or two there is no reason to keep them folded. */
export function enter(id: string): MenuPlace {
  const section = findSection(id)
  if (!section) return {}
  const groups = menuGroups(section)
  return { section: section.id, group: groups.length < 3 ? groups[0].name : undefined }
}

/** Where the menu stands for an address: at the tool, in its own section. */
export function placeOf(pathname: string): MenuPlace {
  const [, first, second, third] = pathname.split('/')
  if (first !== 'tools') return {}
  if (second === 'section') return enter(third)
  const tool = findTool(second)
  return tool ? { section: tool.category, group: tool.group } : {}
}

/** Words that say nothing about which tool is meant. */
const EMPTY_WORDS = /^(?:online|free|tools?|my|please)$/

const plainWords = (query: string) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word && !EMPTY_WORDS.test(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, '') : word))

/** Every tool once, best match first. */
export function rankTools(query: string): ToolMeta[] {
  const rank = (words: string) =>
    words
      ? tools
          .map((tool) => ({ tool, score: searchTool(tool, categoryLabel[tool.category], words) }))
          .filter(({ score }) => score > 0)
          .sort((a, b) => b.score - a.score || a.tool.code.localeCompare(b.tool.code))
          .map(({ tool }) => tool)
      : []
  // as typed; then "merge pdfs" and "compress my files" by what counts in them.
  // "file" goes last, since encrypting a file and a PDF are two tools
  const plain = plainWords(query)
  const tries = [query.trim(), plain.join(' '), plain.filter((word) => word !== 'file').join(' ')]
  for (const words of tries) {
    const found = rank(words)
    if (found.length) return found
  }
  return []
}

/** Words that name a section lead to it, too. */
export function findSections(query: string): Section[] {
  const q = query.trim().toLowerCase()
  return q
    ? sections.filter(({ label, term }) =>
        [label, term].some((name) => name.toLowerCase().startsWith(q)),
      )
    : []
}
