import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import {
  BLUR_MAX,
  blurSteps,
  formatPx,
  fractionToPx,
  sliderToFraction,
} from '@/ops/image/adjustOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { ComparePreview } from '@/components/tool/ComparePreview'
import { meta } from './meta'

export default function ImageBlurTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [level, setLevel] = useState(30)
  const radius = sliderToFraction(level, BLUR_MAX)
  const steps = useMemo(() => blurSteps(radius), [radius])
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const source = preview.source

  const readout = source
    ? formatPx(fractionToPx(radius, source.sourceWidth, source.sourceHeight))
    : `${level}%`

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Blurring', suffix: '-blurred' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="BLUR"
      onRun={run}
      canRun={steps.length > 0 && !preview.error}
      footnote="PNG and WebP stay as they are; other formats come back as JPEG"
      workbench={
        file ? <ComparePreview label="C · Preview" preview={preview} compare /> : undefined
      }
      settings={
        <>
          <Field label="Strength" aside={readout}>
            <Slider
              min={0}
              max={100}
              value={[level]}
              onValueChange={([v]) => setLevel(v)}
              aria-label="Blur strength"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The pixel figure is for the first picture at its full size. Other pictures in the batch
            are blurred by the same share of their own size, so they all come out equally soft.
          </p>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            To hide only a face or a line of text, use Redact: a blur over the whole picture is not
            the same as hiding one part of it.
          </p>
        </>
      }
    />
  )
}
