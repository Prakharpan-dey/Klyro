import { cn } from '@/lib/utils'
import { CopyButton } from './CopyButton'

const MAX_CHARS = 20_000

/** Text a tool is about to write. It can be copied only when all of it is here. */
export function TextPreview({
  text,
  partial,
  label,
  wrap = false,
}: {
  text: string
  /** made from the start of the file only */
  partial: boolean
  label: string
  /** break long lines, for text made of sentences */
  wrap?: boolean
}) {
  const cut = text.length > MAX_CHARS
  return (
    <div className="mt-3.5">
      <pre
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cn(
          'max-h-[420px] overflow-auto border border-line-soft p-3 font-mono text-[11.5px] leading-relaxed text-soft outline-none focus-visible:ring-1 focus-visible:ring-ring',
          wrap && 'break-words whitespace-pre-wrap',
        )}
      >
        {cut ? `${text.slice(0, MAX_CHARS)}…` : text}
      </pre>
      <div className="mt-2 flex items-center justify-between gap-3 readout text-[10px] text-faint normal-case">
        <span>
          {cut || partial ? 'Only the start is shown · saving covers it all' : 'All of it'}
        </span>
        {!partial && (
          <CopyButton value={text} label={label}>
            COPY ALL
          </CopyButton>
        )}
      </div>
    </div>
  )
}
