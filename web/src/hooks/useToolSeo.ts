import { useEffect, useState } from 'react'
import type { ToolMeta, ToolSeo } from '@/tools/types'

const cache = new Map<string, ToolSeo>()

/**
 * A tool's search copy. It lives in its own chunk so a hundred tools' worth of
 * paragraphs is not in the bundle every page downloads; the prerendered HTML
 * already carries it for anything that reads the page without running it.
 */
export function useToolSeo(tool: ToolMeta): ToolSeo | undefined {
  const { slug } = tool
  const [loaded, setLoaded] = useState<{ slug: string; seo: ToolSeo }>()

  useEffect(() => {
    if (cache.has(slug)) return
    let live = true
    import('@/tools/loaders')
      .then(({ loadSeo }) => loadSeo(tool))
      .then((seo) => {
        if (!seo) return
        cache.set(slug, seo)
        if (live) setLoaded({ slug, seo })
      })
    return () => {
      live = false
    }
  }, [slug, tool])

  return cache.get(slug) ?? (loaded?.slug === slug ? loaded.seo : undefined)
}
