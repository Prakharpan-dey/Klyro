import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { extensionFor } from '@/lib/imageMath'
import { useFileJob } from '@/hooks/useFileJob'
import { splitEdges, splitIntoGrid } from '@/ops/image/edit/combine'
import { pickFormat } from '@/ops/image/engine/pipeline'
import { baseName } from '@/ops/names'
import { isThumbnail, useThumbnails } from '@/hooks/useThumbnails'
import { meta } from './meta'

const PRESETS = [
  { cols: 3, rows: 1, hint: 'carousel' },
  { cols: 3, rows: 3, hint: 'grid post' },
  { cols: 2, rows: 2, hint: 'quarters' },
]

export default function ImageGridSplitTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const thumbs = useThumbnails(files.list, 1000)
  const thumb = file ? thumbs.get(file) : undefined

  const [cols, setCols] = useState(3)
  const [rows, setRows] = useState(3)
  const count = cols * rows
  const ext = file ? extensionFor(pickFormat('keep', file.type)).toUpperCase() : ''

  const run = () => job.run((progress) => splitIntoGrid(file, rows, cols, progress))

  // "320 × 400", or "333–334 × 400" when the side does not divide evenly
  const span = (total: number, parts: number) => {
    const lo = Math.floor(total / parts)
    const hi = Math.ceil(total / parts)
    return lo === hi ? `${lo}` : `${lo}–${hi}`
  }
  const tileSize =
    thumb && isThumbnail(thumb) ? `${span(thumb.width, cols)} × ${span(thumb.height, rows)} px` : ''

  const workbench = file ? (
    <Panel
      label="C · Cut lines"
      meta={
        thumb && isThumbnail(thumb) ? (
          <span className="text-foreground">
            {thumb.width} × {thumb.height} px
          </span>
        ) : thumb ? (
          <span className="text-destructive">Unreadable</span>
        ) : (
          <span className="text-dim">Reading…</span>
        )
      }
    >
      {thumb && isThumbnail(thumb) && (
        <div className="mt-3.5 flex justify-center">
          <div
            className="relative max-w-full"
            style={{
              aspectRatio: `${thumb.width} / ${thumb.height}`,
              width: `min(100%, ${(460 * thumb.width) / thumb.height}px)`,
            }}
          >
            <img src={thumb.url} alt="" className="absolute inset-0 size-full" draggable={false} />
            {splitEdges(thumb.width, cols)
              .slice(1, -1)
              .map((x) => (
                <div
                  key={`c${x}`}
                  className="absolute inset-y-0 w-px bg-primary shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
                  style={{ left: `${(x / thumb.width) * 100}%` }}
                />
              ))}
            {splitEdges(thumb.height, rows)
              .slice(1, -1)
              .map((y) => (
                <div
                  key={`r${y}`}
                  className="absolute inset-x-0 h-px bg-primary shadow-[0_0_0_1px_rgb(0_0_0/0.35)]"
                  style={{ top: `${(y / thumb.height) * 100}%` }}
                />
              ))}
          </div>
        </div>
      )}
      {thumb && !isThumbnail(thumb) && (
        <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
          {thumb.error}
        </p>
      )}
      {tileSize && (
        <p className="mt-3 font-sans text-[12.5px] text-soft">
          <span className="text-foreground">
            {count} tile{count === 1 ? '' : 's'}
          </span>{' '}
          of {tileSize}, saved as {ext}. Odd pixels are shared out, so nothing is trimmed.
        </p>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="SPLIT"
      zipName={file ? `${baseName(file.name)}-tiles.zip` : undefined}
      onRun={run}
      canRun={Boolean(thumb && isThumbnail(thumb)) && count > 1}
      intakeHint="One picture at a time."
      footnote="Tiles are named by row and column, e.g. photo-r1c2, and save together as a zip"
      settings={
        <>
          <Field label="Presets">
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => {
                const on = p.cols === cols && p.rows === rows
                return (
                  <Button
                    key={`${p.cols}x${p.rows}`}
                    variant="outline"
                    aria-pressed={on}
                    onClick={() => {
                      setCols(p.cols)
                      setRows(p.rows)
                    }}
                    className="h-auto flex-col gap-0.5 py-2 aria-pressed:border-primary aria-pressed:text-primary"
                  >
                    <span>
                      {p.cols}×{p.rows}
                    </span>
                    <span className="text-[12px] tracking-normal text-dim normal-case">
                      {p.hint}
                    </span>
                  </Button>
                )
              })}
            </div>
          </Field>

          <Field label="Columns" aside={cols}>
            <Slider
              min={1}
              max={10}
              step={1}
              value={[cols]}
              onValueChange={([v]) => setCols(v)}
              aria-label="Columns"
            />
          </Field>

          <Field label="Rows" aside={rows}>
            <Slider
              min={1}
              max={10}
              step={1}
              value={[rows]}
              onValueChange={([v]) => setRows(v)}
              aria-label="Rows"
            />
          </Field>

          {count === 1 && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              One by one is the picture itself.
            </p>
          )}
        </>
      }
    />
  )
}
