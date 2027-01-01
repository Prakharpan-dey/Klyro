import type { MouseEvent, ReactNode } from 'react'
import { Panel } from '@/components/console/Panel'
import type { RasterPreview } from '@/hooks/useRasterPreview'

/**
 * The live preview shared by the Edit tools: the result of the same steps
 * the run will use, at preview size. A checkerboard shows through anything
 * transparent; `overlay` is laid exactly over the picture (grid lines, text
 * boxes); `onPick` reports a click as fractions of the picture.
 */

interface EditPreviewProps {
  file: File | undefined
  preview: RasterPreview
  label?: string
  /** readout on the right of the panel header, e.g. the output size */
  meta?: ReactNode
  hint?: string
  overlay?: ReactNode
  onPick?: (x: number, y: number) => void
  /** short description of the picture for screen readers */
  alt: string
}

const CHECKER = {
  backgroundImage: 'repeating-conic-gradient(var(--well) 0 25%, var(--panel) 0 50%)',
  backgroundSize: '16px 16px',
}

export function EditPreview({
  file,
  preview,
  label = 'C · Preview',
  meta,
  hint,
  overlay,
  onPick,
  alt,
}: EditPreviewProps) {
  const pick = (e: MouseEvent<HTMLImageElement>) => {
    if (!onPick) return
    const r = e.currentTarget.getBoundingClientRect()
    onPick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }

  return (
    <Panel
      label={label}
      tone="deep"
      meta={
        preview.error ? (
          <span className="text-destructive">Cannot preview</span>
        ) : preview.busy ? (
          <span className="text-primary">Updating</span>
        ) : (
          (meta ?? <span className="text-dim">{file ? 'Live' : 'Idle'}</span>)
        )
      }
    >
      {hint && file && (
        <p className="mt-3.5 font-sans text-[12.5px] leading-relaxed text-faint">{hint}</p>
      )}
      <div
        className="mt-3 flex min-h-40 items-center justify-center border border-line-soft p-4"
        style={CHECKER}
      >
        {!file ? (
          <p className="font-sans text-[12.5px] text-faint">Add a picture to see it here.</p>
        ) : preview.error ? (
          <p role="alert" className="font-sans text-[12.5px] text-destructive">
            {preview.error}
          </p>
        ) : preview.url ? (
          <div className="relative inline-block max-w-full touch-none select-none">
            <img
              src={preview.url}
              alt={alt}
              draggable={false}
              onClick={pick}
              className={`block max-h-[min(60vh,560px)] max-w-full ${onPick ? 'cursor-crosshair' : ''}`}
            />
            {overlay}
          </div>
        ) : (
          <p className="font-sans text-[12.5px] leading-relaxed text-faint">Opening…</p>
        )}
      </div>
    </Panel>
  )
}

/** A colour well with its hex beside it. */
export function ColourInput({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (v: string) => void
  label: string
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-8 w-10 cursor-pointer border border-input bg-transparent"
      />
      <span className="readout text-soft">{value}</span>
    </div>
  )
}
