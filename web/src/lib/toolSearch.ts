import type { ToolMeta } from '@/tools/types'

/**
 * Ranking for the command palette.
 *
 * cmdk's built-in matcher is fuzzy: "meme" matches the m, e, m, e scattered
 * through "Merge PDFs into one file", and with a hundred tools that puts the
 * wrong one first. Here every typed word has to appear as written, and where it
 * appears decides the order: a whole title beats the start of one, which beats a
 * word inside it, then the code or section, then the one-line summary.
 */

/** Fields in order of weight: title, then code/slug/section, then summary. */
export interface SearchFields {
  title: string
  /** the tool's own section; typing its name exactly ranks just under a title start */
  section?: string
  tags?: string[]
  summary?: string
}

function wordStart(text: string, token: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text)
}

function tokenScore(
  f: { title: string; section: string; tags: string; summary: string },
  token: string,
): number {
  if (f.title.startsWith(token)) return 0.95
  if (f.section === token) return 0.9
  if (wordStart(f.title, token)) return 0.85
  if (f.title.includes(token)) return 0.7
  if (wordStart(f.tags, token)) return 0.55
  if (f.tags.includes(token)) return 0.45
  if (wordStart(f.summary, token)) return 0.3
  if (f.summary.includes(token)) return 0.2
  return 0
}

/** Words people type between the ones that matter: "yaml to json", "make a gif". */
const FILLERS = new Set(['a', 'an', 'the', 'to', 'into', 'and', 'or', 'of', 'in', 'from'])

/**
 * "pdf to csv" must not open CSV → PDF. For a query that names a direction,
 * says whether a title such as "CSV → PDF" goes that way, or the other.
 */
function direction(title: string, typed: string[]): 'same' | 'reversed' | undefined {
  const [from, to] = title.split('→').map((side) => side.trim())
  const middle = typed.indexOf('to')
  if (!to || middle < 1 || middle === typed.length - 1) return undefined
  const [source, target] = [typed[middle - 1], typed[middle + 1]]
  if (to.includes(target) && !from.includes(target)) return 'same'
  return from.includes(target) || to.includes(source) ? 'reversed' : undefined
}

/** 0 hides the item; otherwise higher is better, at most 1. */
export function scoreSearch(fields: SearchFields, query: string): number {
  const typed = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!typed.length) return 1
  const telling = typed.filter((word) => !FILLERS.has(word))
  const tokens = telling.length ? telling : typed
  const f = {
    title: fields.title.toLowerCase(),
    section: (fields.section ?? '').toLowerCase(),
    tags: (fields.tags ?? []).join(' ').toLowerCase(),
    summary: (fields.summary ?? '').toLowerCase(),
  }
  // the whole name beats a longer one that only starts the same: Merge, not Merge CSV
  if (f.title.replace('→', 'to') === typed.join(' ')) return 1
  // some phrases mean one tool, whatever its words would add up to
  if (typed.length > 1 && f.tags.includes(typed.join(' '))) return 0.97
  const way = direction(f.title, typed)
  let total = 0
  for (const token of tokens) {
    const s = tokenScore(f, token)
    if (!s) return 0
    total += s
  }
  const score = total / tokens.length
  return way === 'reversed' ? score * 0.4 : score
}

/** What a tool is searched by, the same in the palette, the side rail and the lists. */
export function searchTool(tool: ToolMeta, section: string, query: string): number {
  return scoreSearch(
    {
      title: tool.title,
      section,
      tags: [tool.code, tool.slug.replace(/-/g, ' '), section, tool.group, tool.words ?? ''],
      summary: tool.summary,
    },
    query,
  )
}
