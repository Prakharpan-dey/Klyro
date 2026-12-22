import type { ReactNode } from 'react'
import { Panel } from '@/components/console/Panel'
import { cn } from '@/lib/utils'
import type { useDataInput } from '@/hooks/useDataInput'

/** The preview panel of a data tool: what is wrong, what to do first, or the preview. */
export function DataPreview({
  input,
  problem,
  help,
  busy = false,
  empty,
  notes = [],
  children,
}: {
  input: Pick<ReturnType<typeof useDataInput>, 'sources'>
  problem?: string
  /** more about the problem, shown under it */
  help?: ReactNode
  /** a newer preview is on its way */
  busy?: boolean
  /** shown before there is anything to preview */
  empty: string
  notes?: string[]
  /** the preview, once there is one */
  children?: ReactNode
}) {
  const { sources } = input
  return (
    <Panel
      label="C · Preview"
      tone="deep"
      meta={
        busy ? (
          <span className="text-dim">Reading…</span>
        ) : (
          sources.length > 1 && <span className="text-dim normal-case">{sources[0].name}</span>
        )
      }
    >
      {problem ? (
        <>
          <p role="alert" className="mt-3.5 font-sans text-[12.5px] text-destructive">
            {problem}
          </p>
          {help}
        </>
      ) : children && sources.length ? (
        <div className={cn(busy && 'opacity-60')} aria-busy={busy}>
          {children}
          {notes.length > 0 && (
            <p role="status" className="mt-2 font-sans text-[12px] text-egress">
              {notes.join(' ')}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-3.5 font-sans text-[12.5px] text-faint">{busy ? 'Reading…' : empty}</p>
      )}
    </Panel>
  )
}
