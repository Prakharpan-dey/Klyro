import type { ReactNode } from 'react'
import { CopyButton } from './CopyButton'

export interface ValueRow {
  label: string
  value: string
  /** shown in place of the plain value */
  show?: ReactNode
  note?: string
  /** a sentence and not a value, so there is nothing to copy */
  plain?: boolean
}

/** Named values, each with its own copy button. */
export function ValueRows({ rows, label }: { rows: ValueRow[]; label: string }) {
  return (
    <dl aria-label={label} className="mt-3.5 border border-line-soft">
      {rows.map(({ label: name, value, show, note, plain }, i) => (
        <div
          // names can repeat: a token may hold one claim twice
          key={`${i} ${name}`}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line-soft px-3 py-2 last:border-0 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto]"
        >
          <dt className="col-span-2 font-sans text-[12px] text-dim sm:col-span-1">{name}</dt>
          <dd className="min-w-0 font-mono text-[12.5px] break-words text-foreground">
            {show ?? value}
            {note && <span className="block font-sans text-[11.5px] text-faint">{note}</span>}
          </dd>
          {plain ? <span /> : <CopyButton value={value} label={name} />}
        </div>
      ))}
    </dl>
  )
}
