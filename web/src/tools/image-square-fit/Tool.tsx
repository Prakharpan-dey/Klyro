import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useFileJob } from '@/lib/useFileJob'
import { fitBox, type FitParams } from '@/ops/image/editOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { ColourInput, EditPreview } from '@/components/tool/EditPreview'
import { meta } from './meta'

const RATIOS = {
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
  '3:2': 3 / 2,
} as const
type RatioName = keyof typeof RATIOS
type SizeName = 'keep' | '1080' | '2048'

export default function ImageSquareFitTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [ratio, setRatio] = useState<RatioName>('1:1')
  const [background, setBackground] = useState<FitParams['background']>('blur')
  const [colour, setColour] = useState('#ffffff')
  const [size, setSize] = useState<SizeName>('keep')

  const base: FitParams = { ratio: RATIOS[ratio], background, colour }
  const target = size === 'keep' ? undefined : Number(size)
  const steps = [{ op: 'fitToRatio', params: { ...base, size: target } }]
  const file = files.list[0]
  // the preview leaves the output size out: same layout, without blowing an
  // 800 px copy back up to 2048
  const preview = useRasterPreview(file, [{ op: 'fitToRatio', params: base }])
  const src = preview.source
  const out = src ? fitBox(src.sourceWidth, src.sourceHeight, RATIOS[ratio], target) : null
  const transparent = background === 'none'

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: transparent ? 'image/png' : 'keep' },
        { label: 'Fitting', suffix: '-fit' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="FIT"
      onRun={run}
      canRun={!preview.error}
      footnote={
        transparent
          ? 'Saved as PNG so the empty bands stay see-through'
          : 'Nothing is cropped · JPEG, PNG and WebP keep their format; other formats come back as JPEG'
      }
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The first picture fitted to the frame"
          meta={out && <span className="text-local">{`${out.width} × ${out.height} px`}</span>}
        />
      }
      settings={
        <>
          <Field label="Shape">
            <Segmented
              label="Output shape, width to height"
              value={ratio}
              onChange={setRatio}
              options={(Object.keys(RATIOS) as RatioName[]).map((r) => ({ value: r, label: r }))}
            />
          </Field>

          <Field label="Fill the gap with">
            <Segmented
              label="Background"
              value={background}
              onChange={setBackground}
              options={[
                { value: 'blur', label: 'Blur' },
                { value: 'colour', label: 'Colour' },
                { value: 'none', label: 'Clear' },
              ]}
            />
            {background === 'colour' && (
              <ColourInput value={colour} onChange={setColour} label="Background colour" />
            )}
          </Field>

          <Field label="Longer side">
            <Segmented
              label="Output size"
              value={size}
              onChange={setSize}
              options={[
                { value: 'keep', label: 'As is' },
                { value: '1080', label: '1080 px' },
                { value: '2048', label: '2048 px' },
              ]}
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            1:1 and 4:5 suit feed posts, 9:16 stories and reels, 16:9 video thumbnails. The blurred
            fill is the picture itself, enlarged and softened, so the bands match its colours.
          </p>
        </>
      }
    />
  )
}
