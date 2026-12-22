import type { ComponentType } from 'react'
import type { ToolMeta, ToolSeo } from './types'

/**
 * Where every tool's code and search copy can be fetched from.
 *
 * The list alone grows with each tool, so nothing imports this file directly:
 * a tool page reaches it through import(), and the other pages never pay for it.
 */
const pages = import.meta.glob<{ default: ComponentType }>('./*/*/Tool.tsx')
const copy = import.meta.glob<ToolSeo>('./*/*/seo.ts', { import: 'seo' })

export function loadTool({ category, slug }: ToolMeta): Promise<{ default: ComponentType }> {
  return pages[`./${category}/${slug}/Tool.tsx`]()
}

/** The tool's search-result copy, if it has any. */
export async function loadSeo({ category, slug }: ToolMeta): Promise<ToolSeo | undefined> {
  return copy[`./${category}/${slug}/seo.ts`]?.()
}
