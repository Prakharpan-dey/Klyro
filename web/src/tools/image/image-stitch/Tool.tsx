import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useImageFormats } from '@/components/tool/useImageFormats'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { ImageFormat } from '@/lib/imageMath'
import { useFileJob } from '@/lib/useFileJob'
import {
  canvasProblem,
  planStitch,
  stitchImages,
  type Align,
  type StitchLayout,
} from '@/ops/image/combine'
import { meta } from './meta'
import { isThumbnail, useThumbnails, type Thumbnail } from '@/components/tool/useThumbnails'

const CHECKER =
  'repeating-conic-gradient(var(--color-line) 0% 25%, transparent 0% 50%) 50% / 14px 14px'

export default function ImageStitchTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const thumbs = useThumbnails(files.list)
  const formats = useImageFormats(['image/png', 'image/jpeg', 'image/webp'])

  const [layout, setLayout] = useState<StitchLayout>('row')
  const [columns, setColumns] = useState('2')
  const [gap, setGap] = useState('0')
  const [align, setAlign] = useState<Align>('center')
  const [match, setMatch] = useState(true)
  const [transparent, setTransparent] = useState(false)
  const [background, setBackground] = useState('#ffffff')
  const [format, setFormat] = useState<ImageFormat>('image/png')

  const entries = files.list.map((f) => thumbs.get(f))
  const ready = entries.filter(isThumbnail) as Thumbnail[]
  const failed = files.list.filter((f) => {
    const e = thumbs.get(f)
    return e && !isThumbnail(e)
  })
  const loaded = ready.length === files.list.length && files.list.length > 0

  const options = {
    layout,
    columns: Math.max(1, Math.min(50, Math.round(Number(columns)) || 1)),
    gap: Math.max(0, Math.min(500, Math.round(Number(gap)) || 0)),
    align,
    match,
  }
  const plan = loaded ? planStitch(ready, options) : null
  const problem = plan ? canvasProblem(plan) : null
  // JPG has no transparency, so the gaps come out white there
  const fill = transparent && format !== 'image/jpeg' ? null : transparent ? '#ffffff' : background

  const run = () =>
    job.run(async (progress) => [
      await stitchImages(files.list, ready, { ...options, format, background: fill }, progress),
    ])

  const alignLabels =
    layout === 'row'
      ? { start: 'Top', center: 'Middle', end: 'Bottom' }
      : layout === 'column'
        ? { start: 'Left', center: 'Centre', end: 'Right' }
        : { start: 'Top left', center: 'Centre', end: 'Bottom right' }

  const workbench =
    files.list.length > 0 ? (
      <Panel
        label="C · Layout"
        meta={
          plan ? (
            <span className={problem ? 'text-egress' : 'text-foreground'}>
              {plan.width} × {plan.height} px
            </span>
          ) : failed.length ? (
            <span className="text-destructive">Unreadable</span>
          ) : (
            <span className="text-dim">Reading…</span>
          )
        }
      >
        {plan && plan.width > 0 && (
          <div className="mt-3.5 flex justify-center">
            <div
              className="relative max-w-full border border-line-soft"
              style={{
                aspectRatio: `${plan.width} / ${plan.height}`,
                // keep tall layouts on screen: the box is as wide as fits under 420px high
                width: `min(100%, ${(420 * plan.width) / plan.height}px)`,
                background: fill ?? CHECKER,
              }}
            >
              {plan.placements.map((p, i) => (
                <img
                  key={files.files[i]?.id ?? i}
                  src={ready[i]?.url}
                  alt=""
                  draggable={false}
                  className="absolute"
                  style={{
                    left: `${(p.x / plan.width) * 100}%`,
                    top: `${(p.y / plan.height) * 100}%`,
                    width: `${(p.width / plan.width) * 100}%`,
                    height: `${(p.height / plan.height) * 100}%`,
                  }}
                />
              ))}
            </div>
          </div>
        )}
        {problem && (
          <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
            {problem}
          </p>
        )}
        {failed.length > 0 && (
          <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
            {failed.map((f) => f.name).join(', ')} could not be read as a picture. Remove{' '}
            {failed.length === 1 ? 'it' : 'them'} to go on.
          </p>
        )}
      </Panel>
    ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      sortable
      compareSizes={false}
      workbench={workbench}
      runLabel="STITCH"
      onRun={run}
      canRun={loaded && !problem && files.list.length >= 2}
      intakeHint="Two or more pictures. Drag to set the order."
      footnote={
        match
          ? layout === 'row'
            ? 'Every picture is scaled to the height of the first'
            : layout === 'column'
              ? 'Every picture is scaled to the width of the first'
              : 'Every picture is fitted into a cell the size of the first'
          : 'Pictures keep their own sizes'
      }
      settings={
        <>
          <Field label="Layout">
            <Segmented
              label="Layout"
              value={layout}
              onChange={setLayout}
              options={[
                { value: 'row', label: 'Row' },
                { value: 'column', label: 'Column' },
                { value: 'grid', label: 'Grid' },
              ]}
            />
          </Field>

          {layout === 'grid' && (
            <Field label="Columns" htmlFor="stitch-columns">
              <Input
                id="stitch-columns"
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                value={columns}
                onChange={(e) => setColumns(e.target.value)}
              />
            </Field>
          )}

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="stitch-match" className="label">
              Match sizes
            </Label>
            <Switch id="stitch-match" checked={match} onCheckedChange={setMatch} />
          </div>

          <Field label="Align">
            <Segmented
              label="Alignment"
              value={align}
              onChange={setAlign}
              options={(['start', 'center', 'end'] as const).map((value) => ({
                value,
                label: alignLabels[value],
              }))}
            />
          </Field>

          <Field label="Gap" htmlFor="stitch-gap" aside="px">
            <Input
              id="stitch-gap"
              type="number"
              inputMode="numeric"
              min={0}
              max={500}
              value={gap}
              onChange={(e) => setGap(e.target.value)}
            />
          </Field>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="stitch-transparent" className="label">
              Transparent background
            </Label>
            <Switch
              id="stitch-transparent"
              checked={transparent}
              onCheckedChange={setTransparent}
            />
          </div>

          {!transparent && (
            <Field label="Background" htmlFor="stitch-background" aside={background}>
              <input
                id="stitch-background"
                type="color"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                className="h-9 w-full cursor-pointer border border-line bg-transparent"
              />
            </Field>
          )}

          <Field label="Format">
            <Segmented
              label="Output format"
              value={format}
              onChange={setFormat}
              options={formats.options}
            />
          </Field>

          {transparent && format === 'image/jpeg' && (
            <p className="readout text-[10px] text-egress">
              JPG cannot be see-through, so empty space comes out white. Pick PNG or WebP to keep it
              clear.
            </p>
          )}
        </>
      }
    />
  )
}
