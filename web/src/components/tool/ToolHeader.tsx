import { Link } from 'react-router'
import type { ToolMeta } from '@/tools/types'

/** The top of every tool: the way back, its code, its name and what it does. */
export function ToolHeader({ meta }: { meta: ToolMeta }) {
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
      <p className="w-full font-sans text-sm text-soft">{meta.summary}</p>
    </div>
  )
}
