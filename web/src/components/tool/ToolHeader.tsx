import { Link } from 'react-router'
import type { ToolMeta } from '@/tools/types'
import { PinButton } from './PinButton'

/** The top of every tool: the way back, its code, its name and what it does. */
export function ToolHeader({
  meta,
  about,
}: {
  meta: ToolMeta
  /** the longer text, for a tool with no settings to put it under */
  about?: string
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 border-l border-line pl-5">
      <Link to="/console" className="readout text-[10px] text-dim hover:text-foreground">
        ← All tools
      </Link>
      <span className="bg-primary px-[7px] py-1 text-[10px] leading-none font-semibold text-primary-foreground">
        {meta.code}
      </span>
      <h1 className="font-sans text-[26px] leading-tight font-medium tracking-[-0.025em] text-foreground">
        {meta.title}
      </h1>
      <PinButton
        tool={meta}
        className="min-h-6 self-center px-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-[15px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <p className="w-full font-sans text-sm text-soft">{meta.summary}</p>
      {about && (
        <p className="w-full max-w-[62ch] font-sans text-[12.5px] leading-relaxed text-faint">
          {about}
        </p>
      )}
    </div>
  )
}
