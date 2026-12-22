import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/hooks/useRasterPreview'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/hooks/useFileJob'
import { innerCropFor } from '@/ops/image/engine/pixels'
import { editRaster } from '@/ops/image/engine/rasterEdit'
import type { Step } from '@/ops/image/engine/steps'
import { meta } from './meta'
import { ColourInput, EditPreview } from '@/components/tool/EditPreview'

const LIMIT = 45

/** Grid lines every eighth of the picture, thin enough to read a horizon against. */
const GRID = {
  backgroundImage:
    'linear-gradient(to right, rgb(255 255 255 / 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.45) 1px, transparent 1px)',
  backgroundSize: '12.5% 12.5%',
  boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.25)',
}

/** Size of a w×h picture turned by `degrees` with the corners kept. */
function grownSize(w: number, h: number, degrees: number) {
  const a = (degrees * Math.PI) / 180
  const cos = Math.abs(Math.cos(a))
  const sin = Math.abs(Math.sin(a))
  return {
    width: Math.ceil(w * cos + h * sin - 1e-6),
    height: Math.ceil(w * sin + h * cos - 1e-6),
  }
}

export default function ImageStraightenTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [angle, setAngle] = useState(0)
  const [trim, setTrim] = useState(true)
  const [fill, setFill] = useState<'colour' | 'none'>('colour')
  const [colour, setColour] = useState('#ffffff')
  const [grid, setGrid] = useState(true)

  const transparent = !trim && fill === 'none'
  const steps: Step[] = [
    {
      op: 'rotate',
      params: {
        degrees: angle,
        crop: trim,
        background: !trim && fill === 'colour' ? colour : undefined,
      },
    },
  ]
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const src = preview.source
  const out = src
    ? trim
      ? innerCropFor(src.sourceWidth, src.sourceHeight, angle)
      : grownSize(src.sourceWidth, src.sourceHeight, angle)
    : null

  const setClamped = (v: number) => {
    if (Number.isNaN(v)) return
    setAngle(Math.round(Math.min(LIMIT, Math.max(-LIMIT, v)) * 10) / 10)
  }

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: transparent ? 'image/png' : 'keep' },
        { label: 'Straightening', suffix: '-straightened' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="STRAIGHTEN"
      onRun={run}
      canRun={angle !== 0 && !preview.error}
      footnote={
        transparent
          ? 'Saved as PNG so the corners stay see-through'
          : 'JPEG, PNG and WebP keep their format; other formats come back as JPEG'
      }
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The straightened picture"
          hint="Turn until the horizon or an edge runs along a grid line"
          meta={out && <span className="text-local">{`${out.width} × ${out.height} px`}</span>}
          overlay={
            grid && (
              <div className="pointer-events-none absolute inset-0" style={GRID} aria-hidden />
            )
          }
        />
      }
      settings={
        <>
          <Field label="Angle" htmlFor="straighten-angle" aside={`${angle.toFixed(1)}°`}>
            <Slider
              min={-LIMIT}
              max={LIMIT}
              step={0.1}
              value={[angle]}
              onValueChange={([v]) => setClamped(v)}
              aria-label="Angle in degrees, positive turns clockwise"
            />
            <div className="flex items-center gap-2">
              <Input
                id="straighten-angle"
                type="number"
                min={-LIMIT}
                max={LIMIT}
                step={0.1}
                value={angle}
                onChange={(e) => setClamped(e.target.valueAsNumber)}
                className="w-24"
              />
              <span className="readout text-[10px] text-faint">degrees · + is clockwise</span>
              <Button
                variant="outline"
                className="ml-auto h-8"
                onClick={() => setAngle(0)}
                disabled={angle === 0}
              >
                RESET
              </Button>
            </div>
          </Field>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="straighten-grid" className="label">
              Show grid
            </Label>
            <Switch id="straighten-grid" checked={grid} onCheckedChange={setGrid} />
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="straighten-trim" className="label">
              Trim empty corners
            </Label>
            <Switch id="straighten-trim" checked={trim} onCheckedChange={setTrim} />
          </div>

          {!trim && (
            <Field label="Corners">
              <Segmented
                label="Fill for the corners"
                value={fill}
                onChange={setFill}
                options={[
                  { value: 'colour', label: 'Colour' },
                  { value: 'none', label: 'Transparent' },
                ]}
              />
              {fill === 'colour' && (
                <ColourInput value={colour} onChange={setColour} label="Corner colour" />
              )}
            </Field>
          )}

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Trimming keeps the largest upright rectangle inside the turned picture, so a bigger
            angle costs more of the edges. Turn it off to keep every pixel and fill the corners
            instead.
          </p>
        </>
      }
    />
  )
}
