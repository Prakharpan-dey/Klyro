import type { ReactNode } from 'react'
import { DownloadSimpleIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { saveFile } from '@/lib/download'
import { cn } from '@/lib/utils'
import { CopyButton } from './CopyButton'

export function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-3.5 font-sans text-[12.5px] leading-relaxed text-faint">{children}</p>
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="mt-3.5 font-sans text-[12.5px] leading-relaxed text-destructive">
      {children}
    </p>
  )
}

/** Things worth knowing about a result that is there all the same. */
export function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null
  return (
    <div role="status" className="mt-3 flex flex-col gap-1 font-sans text-[12px] text-egress">
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  )
}

export function SaveText({
  text,
  name,
  type = 'text/plain',
  children = 'SAVE',
}: {
  text: string
  name: string
  type?: string
  children?: ReactNode
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => saveFile(new Blob([text], { type }), name)}
      className="tracking-[0.1em]"
    >
      <DownloadSimpleIcon data-icon="inline-start" />
      {children}
    </Button>
  )
}

/** More than this makes the page slow, and nobody reads it here. */
const MOST = 50_000

/** Text that was made, to copy or to save. */
export function LiveText({
  text,
  label,
  name,
  type,
  facts,
  wrap = false,
  prose = false,
}: {
  text: string
  /** what it is, for the copy button and screen readers */
  label: string
  /** the file it is saved as; left out, it can only be copied */
  name?: string
  type?: string
  facts?: string
  /** break long lines, for tokens and keys that have no line breaks */
  wrap?: boolean
  /** the same between words, for sentences */
  prose?: boolean
}) {
  const cut = text.length > MOST
  return (
    <div className="mt-3.5">
      <pre
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cn(
          'max-h-[420px] overflow-auto border border-line-soft p-3 font-mono text-[11.5px] leading-relaxed text-soft outline-none focus-visible:ring-1 focus-visible:ring-ring',
          wrap && 'break-all whitespace-pre-wrap',
          prose && 'break-words whitespace-pre-wrap',
        )}
      >
        {cut ? `${text.slice(0, MOST)}…` : text}
      </pre>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 readout text-[10px] text-faint normal-case">
        <span>
          {facts}
          {cut && `${facts ? ' · ' : ''}only the start is shown here`}
        </span>
        <span className="flex items-center gap-3">
          <CopyButton value={text} label={label}>
            COPY
          </CopyButton>
          {name && <SaveText text={text} name={name} type={type} />}
        </span>
      </div>
    </div>
  )
}
