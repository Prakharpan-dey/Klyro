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

/** 0 hides the item; otherwise higher is better, at most 1. */
export function scoreSearch(fields: SearchFields, query: string): number {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return 1
  const f = {
    title: fields.title.toLowerCase(),
    section: (fields.section ?? '').toLowerCase(),
    tags: (fields.tags ?? []).join(' ').toLowerCase(),
    summary: (fields.summary ?? '').toLowerCase(),
  }
  // the whole name beats a longer one that only starts the same: Merge, not Merge CSV
  if (f.title === tokens.join(' ')) return 1
  let total = 0
  for (const token of tokens) {
    const s = tokenScore(f, token)
    if (!s) return 0
    total += s
  }
  return total / tokens.length
}
