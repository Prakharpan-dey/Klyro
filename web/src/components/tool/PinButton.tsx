import type { ComponentProps } from 'react'
import { PushPinIcon } from '@phosphor-icons/react'
import { usePins } from '@/hooks/usePins'
import { cn } from '@/lib/utils'
import type { ToolMeta } from '@/tools/types'

/** Keeps a tool at the top of the menu, or takes it away again. */
export function PinButton({
  tool,
  className,
  children,
  ...props
}: { tool: ToolMeta } & ComponentProps<'button'>) {
  const { isPinned, toggle } = usePins()
  const on = isPinned(tool)
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Pin ${tool.title}`}
      title={on ? 'Unpin from the menu' : 'Pin to the menu'}
      {...props}
      onClick={(event) => {
        toggle(tool)
        props.onClick?.(event)
      }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 hover:text-foreground',
        on ? 'text-primary' : 'text-faint',
        className,
      )}
    >
      <PushPinIcon weight={on ? 'fill' : 'regular'} aria-hidden />
      {children}
    </button>
  )
}
