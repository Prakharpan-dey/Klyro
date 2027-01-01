import type { ReactNode } from 'react'
import { Panel } from '@/components/console/Panel'
import { useToolSeo } from '@/hooks/useToolSeo'
import { cn } from '@/lib/utils'
import type { ToolMeta } from '@/tools/types'
import { ToolHeader } from './ToolHeader'

/** A tool that answers as you type: settings on one side, the answer on the other. */
export function LiveLayout({
  meta,
  settings,
  children,
  settingsLabel = 'A · Settings',
  resultLabel = 'B · Result',
  resultMeta,
  footnote = 'Worked out in this tab',
  stacked = false,
  below,
}: {
  meta: ToolMeta
  settings: ReactNode
  /** the answer */
  children: ReactNode
  settingsLabel?: string
  resultLabel?: string
  resultMeta?: ReactNode
  footnote?: string
  /** the answer goes underneath, for tables and long text */
  stacked?: boolean
  /** more panels under both */
  below?: ReactNode
}) {
  const about = useToolSeo(meta)?.about
  return (
    <div className="flex flex-col gap-3.5">
      <ToolHeader meta={meta} />
      <div className={cn('grid grid-cols-1 items-start gap-3.5', !stacked && 'lg:grid-cols-2')}>
        <Panel label={settingsLabel} className="flex flex-col gap-5 self-stretch">
          <div className="flex flex-col gap-5">{settings}</div>
          <div className="mt-auto flex flex-col gap-3">
            {about && (
              <p className="max-w-[62ch] font-sans text-[12.5px] leading-relaxed text-faint">
                {about}
              </p>
            )}
            <div className="font-sans text-[12.5px] leading-relaxed text-local">{footnote}</div>
          </div>
        </Panel>
        <Panel label={resultLabel} meta={resultMeta} tone="deep" className="self-stretch">
          {children}
        </Panel>
      </div>
      {below}
    </div>
  )
}
