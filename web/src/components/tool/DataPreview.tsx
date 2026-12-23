import type { ReactNode } from 'react'
import { Panel } from '@/components/console/Panel'
import { cn } from '@/lib/utils'
import type { useDataInput } from '@/hooks/useDataInput'

/** The preview panel of a data tool: what is wrong, what to do first, or the preview. */
export function DataPreview({
  label = 'C · Preview',
  input,
  problem,
  help,
  busy = false,
  empty,
  notes = [],
  children,
}: {
  label?: string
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
      label={label}
      tone="deep"
      meta={
        busy ? (
          <span className="text-dim">Reading…</span>
        ) : (
          sources.length > 1 && (
            <span className="block max-w-44 truncate py-0.5 text-dim normal-case sm:max-w-80">
              {sources[0].name}
            </span>
          )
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
        // out of date until the next one is here, so it cannot be copied either
        <div className={cn(busy && 'opacity-60')} aria-busy={busy} inert={busy}>
          {children}
          {notes.length > 0 && (
            <p
              role="status"
              // about the last result and not the one being made
              className={cn('mt-2 font-sans text-[12px] text-egress', busy && 'invisible')}
            >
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
