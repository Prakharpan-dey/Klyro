import { useState, type ReactNode } from 'react'
import { CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/copyText'

/** A small copy control that ticks for a moment once the text is on the clipboard. */
export function CopyButton({
  value,
  label,
  className,
  children,
}: {
  value: string
  /** what is copied, for the accessible name: "Copy {label}" */
  label: string
  className?: string
  children?: ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!(await copyText(value))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={children ? undefined : `Copy ${label}`}
      className={cn(
        'tap whitespace-nowrap inline-flex shrink-0 items-center justify-center gap-1.5 p-1 text-dim hover:text-foreground',
        className,
      )}
    >
      {copied ? <CheckIcon className="text-local" /> : <CopyIcon />}
      {children}
    </button>
  )
}
