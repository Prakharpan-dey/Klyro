import { lazy, Suspense } from 'react'
import { useParams } from 'react-router'
import { toolSeo } from '@/lib/seo'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'
import { useToolSeo } from '@/hooks/useToolSeo'
import { findTool, tools } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'
import { NotFound } from './NotFound'

// one component per tool for the life of the tab, so a re-render never remounts it
const pages = new Map(
  tools.map((tool) => [
    tool.slug,
    { Tool: lazy(() => import('@/tools/loaders').then(({ loadTool }) => loadTool(tool))) },
  ]),
)

function ToolView({ tool }: { tool: ToolMeta }) {
  useDocumentMeta(toolSeo(tool, useToolSeo(tool)))
  const page = pages.get(tool.slug)!

  return (
    <Suspense fallback={<p className="readout p-6 text-dim">Loading {tool.title}…</p>}>
      {/* key resets tool state when switching between tools */}
      <page.Tool key={tool.slug} />
    </Suspense>
  )
}

export function ToolPage() {
  const { slug } = useParams()
  const tool = findTool(slug)
  // the hook must not run for a slug that has no tool, so the branch comes first
  if (!tool) return <NotFound />
  return <ToolView key={tool.slug} tool={tool} />
}
