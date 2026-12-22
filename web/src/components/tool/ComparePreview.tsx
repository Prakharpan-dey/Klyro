import { useState, type ReactNode } from 'react'
import { Panel } from '@/components/console/Panel'
import type { RasterPreview } from '@/components/tool/useRasterPreview'
import { useRasterUrl } from '@/components/tool/useRasterUrl'

/**
 * The live preview the Adjust tools share: the first picture with the current
 * settings applied, at preview size. With `compare`, a toggle and a
 * press-and-hold on the picture show the untouched original instead.
 */

interface ComparePreviewProps {
  label: string
  preview: RasterPreview
  /** offer a look at the original beside the edited version */
  compare?: boolean
  /** laid exactly over the picture, for tools that draw on it */
  overlay?: ReactNode
  hint?: ReactNode
  children?: ReactNode
}

export function ComparePreview({
  label,
  preview,
  compare = false,
  overlay,
  hint,
  children,
}: ComparePreviewProps) {
  const [pinned, setPinned] = useState(false)
  const [held, setHeld] = useState(false)
  const original = useRasterUrl(compare ? preview.source?.raster : null)
  const showOriginal = compare && (pinned || held) && !!original
  const src = showOriginal ? original : preview.url

  const size = preview.source
    ? `${preview.source.sourceWidth} × ${preview.source.sourceHeight} px`
    : 'Opening…'

  const hold = compare
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          e.preventDefault()
          setHeld(true)
        },
        onPointerUp: () => setHeld(false),
        onPointerLeave: () => setHeld(false),
        onPointerCancel: () => setHeld(false),
      }
    : {}

  return (
    <Panel
      label={label}
      tone="deep"
      meta={
        preview.error ? (
          <span className="text-destructive">{preview.error}</span>
        ) : (
          <span className="text-dim">
            {preview.busy && preview.url ? 'Updating… · ' : ''}
            {size}
          </span>
        )
      }
    >
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <p className="readout text-[10px] text-faint">
          {hint ??
            (compare ? 'Press and hold the picture to see the original' : 'First picture, shrunk')}
        </p>
        {compare && (
          <button
            type="button"
            aria-pressed={pinned}
            onClick={() => setPinned((p) => !p)}
            className="readout border border-line px-2 py-1 text-[10px] text-dim hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
          >
            {pinned ? 'Showing original' : 'Show original'}
          </button>
        )}
      </div>

      <div className="mt-3 flex justify-center border border-line-soft bg-raised p-4">
        {src ? (
          <div className="relative inline-block max-w-full touch-none select-none" {...hold}>
            <img
              src={src}
              alt={showOriginal ? 'The original picture' : 'Preview with the current settings'}
              draggable={false}
              className="block max-h-[min(60vh,560px)] max-w-full"
            />
            {showOriginal && (
              <span className="absolute top-2 left-2 bg-background/80 px-1.5 py-0.5 readout text-[10px] text-foreground">
                Original
              </span>
            )}
            {overlay}
          </div>
        ) : (
          <p className="py-16 readout text-[11px] text-dim">
            {preview.error ? 'This picture cannot be previewed' : 'Rendering the preview…'}
          </p>
        )}
      </div>
      {children}
    </Panel>
  )
}
