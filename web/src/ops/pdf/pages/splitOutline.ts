import { formatPageList } from '@/lib/pageRange'
import type { OutputFile, Progress } from '@/ops/types'
import { loadPdf, savePdf } from '../core/load'
import { readOutline, writeOutline, type OutlineNode } from '../core/outline'
import { pagePicker } from '../core/pagePicker'

/** 1 cuts at the outermost bookmarks, 2 also at the ones directly inside them. */
export type SplitLevel = 1 | 2

export interface Section {
  title: string
  /** 0-based, both included */
  start: number
  end: number
}

export interface OutlineSummary {
  pages: number
  tree: OutlineNode[]
}

/** Characters that are invisible or flip the reading direction; they can disguise a name. */
export const HIDDEN_CHARS =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g

/** A name Windows, macOS and Linux all accept. The ending is kept when it has to be shortened. */
export function safeFileName(text: string, fallback: string): string {
  let name = text
    .normalize('NFC')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(HIDDEN_CHARS, '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  const letters = [...name]
  if (letters.length > 80) {
    const ending = /\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? ''
    name = letters.slice(0, 80 - ending.length).join('') + ending
  }
  // Windows drops these from the end by itself, which could make two names collide
  name = name.replace(/[. ]+$/, '')
  if (!name) return fallback
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name
}

/** Where a bookmark starts. A heading that leads nowhere starts where its first child does. */
function startOf(node: OutlineNode): number | null {
  if (node.page !== null) return node.page
  for (const child of node.children) {
    const page = startOf(child)
    if (page !== null) return page
  }
  return null
}

/**
 * The files a split would write.
 *
 * Each section runs to the page before the next one starts, in page order, so
 * every page lands in exactly one file. Bookmarks that start on the same page
 * cannot be pulled apart, so they share a file named after them. Pages before
 * the first bookmark become "Front matter".
 */
export function planSections(tree: OutlineNode[], pages: number, level: SplitLevel): Section[] {
  const marks = level === 1 ? tree : tree.flatMap((node) => [node, ...node.children])
  const byPage = new Map<number, string[]>()
  for (const node of marks) {
    const page = startOf(node)
    if (page === null || page >= pages) continue
    const titles = byPage.get(page) ?? []
    titles.push(node.title || 'Untitled')
    byPage.set(page, titles)
  }

  const starts = [...byPage].sort(([a], [b]) => a - b)
  const sections = starts.map(([start, titles], i) => ({
    title:
      titles.length === 1
        ? titles[0]
        : titles.length === 2
          ? titles.join(' + ')
          : `${titles[0]} + ${titles.length - 1} more`,
    start,
    end: (starts[i + 1]?.[0] ?? pages) - 1,
  }))
  if (sections.length && sections[0].start > 0) {
    sections.unshift({ title: 'Front matter', start: 0, end: sections[0].start - 1 })
  }
  return sections
}

/** File names in order: "01 Chapter one.pdf". The number keeps them unique and sorted. */
export function sectionNames(sections: Section[]): string[] {
  const width = Math.max(2, String(sections.length).length)
  return sections.map(
    (s, i) => `${String(i + 1).padStart(width, '0')} ${safeFileName(s.title, 'Untitled')}.pdf`,
  )
}

/** The bookmarks that open a page inside the section, with page numbers counted from its start. */
export function clipOutline(tree: OutlineNode[], { start, end }: Section): OutlineNode[] {
  return tree.flatMap((node) => {
    const children = clipOutline(node.children, { title: '', start, end })
    if (node.page === null || node.page < start || node.page > end) return children
    // `original` points into the source file, so it cannot come along
    return [{ title: node.title, page: node.page - start, children, closed: node.closed }]
  })
}

export async function readBookmarks(file: File): Promise<OutlineSummary> {
  const doc = await loadPdf(file)
  return { pages: doc.getPageCount(), tree: await readOutline(doc) }
}

export async function splitByOutline(
  file: File,
  level: SplitLevel,
  onProgress?: Progress,
): Promise<OutputFile[]> {
  const src = await loadPdf(file)
  const tree = await readOutline(src)
  if (!tree.length) {
    throw new Error(`${file.name} has no bookmarks. Use Split to cut it by page numbers instead.`)
  }
  const sections = planSections(tree, src.getPageCount(), level)
  if (!sections.length) {
    throw new Error(
      `None of the bookmarks in ${file.name} open a page. Use Split to cut it by page numbers instead.`,
    )
  }
  const names = sectionNames(sections)
  const { pick } = await pagePicker(src)

  const results: OutputFile[] = []
  for (const [i, section] of sections.entries()) {
    onProgress?.(i, sections.length, names[i])
    const pages = Array.from(
      { length: section.end - section.start + 1 },
      (_, k) => section.start + k,
    )
    const out = await pick(pages)
    await writeOutline(out, clipOutline(tree, section))
    results.push({
      file: await savePdf(out, names[i]),
      sourceName: file.name,
      sourceSize: file.size,
      note: `${pages.length === 1 ? 'page' : 'pages'} ${formatPageList(pages)}`,
    })
  }
  onProgress?.(sections.length, sections.length, 'Done')
  return results
}
