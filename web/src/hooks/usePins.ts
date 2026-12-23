import { useMemo, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { getPins, MOST_PINS, onPins, togglePin } from '@/lib/pins'
import { findTool } from '@/tools/registry'
import type { ToolMeta } from '@/tools/types'

/** The pinned tools, the same in every place that shows them. */
export function usePins() {
  const slugs = useSyncExternalStore(onPins, getPins)
  // a tool that is gone or renamed is passed over, and takes no room on the screen
  const pinned = useMemo(() => slugs.flatMap((slug) => findTool(slug) ?? []), [slugs])
  const toggle = (tool: ToolMeta) => {
    if (!togglePin(tool.slug, (slug) => Boolean(findTool(slug))))
      toast(`${MOST_PINS} pins are the most. Unpin one first`)
  }
  return { pinned, isPinned: (tool: ToolMeta) => slugs.includes(tool.slug), toggle }
}
