import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import {
  formatPx,
  fractionToPx,
  SHARPEN_RADIUS_MAX,
  sharpenSteps,
  sliderToFraction,
} from '@/ops/image/adjustOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { ComparePreview } from '@/components/tool/ComparePreview'
import { meta } from './meta'
import { useCentreCrop } from './useCentreCrop'

function ActualSize({ title, src, width }: { title: string; src: string | null; width: number }) {
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <figcaption className="readout text-[10px] text-faint">{title}</figcaption>
      <div className="overflow-hidden border border-line-soft bg-raised">
        {src ? (
          <img
            src={src}
            alt={`${title}, middle of the picture at actual size`}
            width={width}
            className="block max-w-none"
            style={{ imageRendering: 'pixelated' }}
          />
        ) : (
          <div className="aspect-square w-full" />
        )}
      </div>
    </figure>
  )
}

export default function ImageSharpenTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [amount, setAmount] = useState(100)
  const [radiusLevel, setRadiusLevel] = useState(35)
  const [threshold, setThreshold] = useState(2)

  const radius = sliderToFraction(radiusLevel, SHARPEN_RADIUS_MAX)
  const steps = useMemo(
    () => sharpenSteps({ amount, radius, threshold }),
    [amount, radius, threshold],
  )
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const crop = useCentreCrop(file, steps)
  const source = preview.source

  const radiusReadout = source
    ? formatPx(Math.max(0.5, fractionToPx(radius, source.sourceWidth, source.sourceHeight)))
    : `${radiusLevel}%`

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Sharpening', suffix: '-sharpened' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="SHARPEN"
      onRun={run}
      canRun={steps.length > 0 && !preview.error && !crop.error}
      footnote="PNG and WebP stay as they are; other formats come back as JPEG"
      outputLabel={file ? 'E · Output' : undefined}
      workbench={
        file ? (
          <>
            <Panel
              label="C · Actual size"
              tone="deep"
              meta={
                crop.error ? (
                  <span className="text-destructive">{crop.error}</span>
                ) : (
                  <span className="text-dim">
                    {crop.busy && crop.after ? 'Updating… · ' : ''}
                    {crop.width ? `${crop.width} × ${crop.height} px from the middle` : 'Opening…'}
                  </span>
                )
              }
            >
              <p className="mt-3.5 readout text-[10px] text-faint">
                One screen pixel per picture pixel, where sharpening actually shows
              </p>
              {crop.error ? (
                <p className="mt-3 py-10 text-center readout text-[11px] text-dim">
                  This picture cannot be previewed
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ActualSize title="Before" src={crop.before} width={crop.width} />
                  <ActualSize title="After" src={crop.after} width={crop.width} />
                </div>
              )}
            </Panel>
            <ComparePreview label="D · Whole picture" preview={preview} compare />
          </>
        ) : undefined
      }
      settings={
        <>
          <Field label="Amount" aside={`${amount}%`}>
            <Slider
              min={0}
              max={500}
              step={5}
              value={[amount]}
              onValueChange={([v]) => setAmount(v)}
              aria-label="Sharpening amount"
            />
          </Field>

          <Field label="Radius" aside={radiusReadout}>
            <Slider
              min={1}
              max={100}
              value={[radiusLevel]}
              onValueChange={([v]) => setRadiusLevel(v)}
              aria-label="Sharpening radius"
            />
          </Field>

          <Field label="Threshold" aside={`${threshold} levels`}>
            <Slider
              min={0}
              max={50}
              value={[threshold]}
              onValueChange={([v]) => setThreshold(v)}
              aria-label="Threshold"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Amount is how much stronger edges get; radius is how wide a line counts as an edge, so
            keep it small for fine detail and text. Threshold leaves gentle changes such as skin and
            sky alone, which keeps noise from being sharpened too.
          </p>
        </>
      }
    />
  )
}
