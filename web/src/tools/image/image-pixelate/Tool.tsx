import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import {
  BLOCK_MAX,
  formatPx,
  fractionToPx,
  pixelateSteps,
  sliderToFraction,
} from '@/ops/image/adjustOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { ComparePreview } from '@/components/tool/ComparePreview'
import { meta } from './meta'

export default function ImagePixelateTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [level, setLevel] = useState(30)
  const block = sliderToFraction(level, BLOCK_MAX)
  const steps = useMemo(() => pixelateSteps(block), [block])
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const source = preview.source

  const readout = source
    ? formatPx(Math.max(1, fractionToPx(block, source.sourceWidth, source.sourceHeight)))
    : `${level}%`

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Pixelating', suffix: '-pixelated' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="PIXELATE"
      onRun={run}
      canRun={steps.length > 0 && !preview.error}
      footnote="PNG and WebP stay as they are; other formats come back as JPEG"
      workbench={
        file ? <ComparePreview label="C · Preview" preview={preview} compare /> : undefined
      }
      settings={
        <>
          <Field label="Block size" aside={readout}>
            <Slider
              min={0}
              max={100}
              value={[level]}
              onValueChange={([v]) => setLevel(v)}
              aria-label="Block size"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Each block is the average colour of the pixels under it. The pixel figure is for the
            first picture at full size; the rest of the batch gets blocks of the same share of their
            own size.
          </p>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            To hide one part of a picture, such as a face or a number plate, use Redact.
          </p>
        </>
      }
    />
  )
}
