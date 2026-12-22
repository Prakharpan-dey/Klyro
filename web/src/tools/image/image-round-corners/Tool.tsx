import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import { circleSquare, type RoundParams } from '@/ops/image/editOps'
import { editRaster } from '@/ops/image/rasterEdit'
import type { OutputFile, Progress } from '@/ops/types'
import { EditPreview } from '@/components/tool/EditPreview'
import { meta } from './meta'

type Shape = 'rounded' | 'circle'

/**
 * WebP keeps transparency, so WebP files stay WebP; everything else becomes
 * PNG. One job takes one format, so the batch runs as two and the progress
 * is added up across both.
 */
async function roundAll(files: File[], params: RoundParams, progress: Progress) {
  const steps = [{ op: 'roundCorners', params }]
  const opts = { label: 'Rounding', suffix: '-rounded' }
  const isWebp = (f: File) => f.type === 'image/webp'
  const out: OutputFile[] = new Array(files.length)
  let before = 0
  for (const [webp, format] of [
    [false, 'image/png'],
    [true, 'image/webp'],
  ] as const) {
    // remember where each file sits, so results come back in the order they were added
    const at = files.flatMap((f, i) => (isWebp(f) === webp ? [i] : []))
    if (!at.length) continue
    const part: Progress = (done, _total, label) => progress(before + done, files.length, label)
    const results = await editRaster(
      at.map((i) => files[i]),
      { steps, format },
      opts,
      part,
    )
    results.forEach((r, k) => (out[at[k]] = r))
    before += at.length
  }
  return out
}

export default function ImageRoundCornersTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [shape, setShape] = useState<Shape>('rounded')
  const [percent, setPercent] = useState(8)

  const params: RoundParams = { radius: percent / 100, circle: shape === 'circle' }
  const file = files.list[0]
  const preview = useRasterPreview(file, [{ op: 'roundCorners', params }])
  const src = preview.source
  const short = src ? Math.min(src.sourceWidth, src.sourceHeight) : null
  const size = src
    ? shape === 'circle'
      ? `${circleSquare(src.sourceWidth, src.sourceHeight).size} × ${short} px`
      : `${src.sourceWidth} × ${src.sourceHeight} px`
    : null

  const run = () => job.run((progress) => roundAll(files.list, params, progress))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel={shape === 'circle' ? 'CUT CIRCLES' : 'ROUND CORNERS'}
      onRun={run}
      canRun={(shape === 'circle' || percent > 0) && !preview.error}
      footnote="Saved as PNG so the corners are see-through · WebP files stay WebP"
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The first picture with rounded corners"
          meta={size && <span className="text-local">{size}</span>}
        />
      }
      settings={
        <>
          <Field label="Shape">
            <Segmented
              label="Shape"
              value={shape}
              onChange={setShape}
              options={[
                { value: 'rounded', label: 'Rounded' },
                { value: 'circle', label: 'Circle' },
              ]}
            />
          </Field>

          {shape === 'rounded' ? (
            <Field
              label="Radius"
              aside={
                short ? `${percent}% · ${Math.round((percent / 100) * short)} px` : `${percent}%`
              }
            >
              <Slider
                min={0}
                max={50}
                value={[percent]}
                onValueChange={([v]) => setPercent(v)}
                aria-label="Corner radius, as a share of the shorter side"
              />
            </Field>
          ) : (
            <p role="status" className="readout text-[11px] text-primary">
              Each picture is cut to a square from its centre, then to a circle.
            </p>
          )}

          {shape === 'rounded' && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              The radius is a share of each picture&apos;s shorter side, so a whole batch gets the
              same curve whatever their sizes. At 50% the short sides become full semicircles.
            </p>
          )}
        </>
      }
    />
  )
}
