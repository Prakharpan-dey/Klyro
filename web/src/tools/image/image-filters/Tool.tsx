import { useEffect, useMemo, useRef, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/hooks/useRasterPreview'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import { filterSteps, PRESETS, shrinkRaster } from '@/ops/image/engine/adjustOps'
import { applyFilter, type FilterName, type Raster } from '@/ops/image/engine/pixels'
import { editRaster } from '@/ops/image/engine/rasterEdit'
import { ComparePreview } from '@/components/tool/ComparePreview'
import { meta } from './meta'

const SWATCH_SIDE = 112

/** One preset drawn small from the first picture, so the choice is made on your own photo. */
function Swatch({
  source,
  filter,
  dark,
  light,
}: {
  source: Raster
  filter: FilterName
  dark: string
  light: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const node = canvas.current
    const ctx = node?.getContext('2d')
    if (!node || !ctx) return
    const out = applyFilter(source, { filter, dark, light })
    node.width = out.width
    node.height = out.height
    ctx.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0)
  }, [source, filter, dark, light])

  return <canvas ref={canvas} aria-hidden className="block aspect-square w-full object-cover" />
}

function ColourField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Field label={label} htmlFor={id} aside={value}>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer border border-line bg-transparent"
      />
    </Field>
  )
}

export default function ImageFiltersTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [filter, setFilter] = useState<FilterName | null>(null)
  const [strength, setStrength] = useState(100)
  const [dark, setDark] = useState('#1b1f3b')
  const [light, setLight] = useState('#f2c14e')

  const steps = useMemo(
    () => (filter ? filterSteps({ filter, strength, dark, light }) : []),
    [filter, strength, dark, light],
  )
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const small = useMemo(
    () => (preview.source ? shrinkRaster(preview.source.raster, SWATCH_SIDE) : null),
    [preview.source],
  )
  const chosen = PRESETS.find((p) => p.id === filter)

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Filtering', suffix: '-filtered' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="APPLY"
      onRun={run}
      canRun={steps.length > 0 && !preview.error}
      footnote="PNG and WebP stay as they are; other formats come back as JPEG"
      workbench={
        file ? <ComparePreview label="C · Preview" preview={preview} compare /> : undefined
      }
      settings={
        <>
          <Field label="Look" aside={chosen?.label ?? 'Pick one'}>
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Filter">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={filter === preset.id}
                  onClick={() => setFilter((f) => (f === preset.id ? null : preset.id))}
                  className="flex flex-col gap-1 border border-line p-1 text-left hover:border-foreground/40 aria-pressed:border-primary"
                >
                  <span className="block aspect-square w-full overflow-hidden bg-raised">
                    {small && (
                      <Swatch source={small} filter={preset.id} dark={dark} light={light} />
                    )}
                  </span>
                  <span className="readout text-[10px] leading-tight text-soft">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          </Field>

          {filter === 'duotone' && (
            <div className="grid grid-cols-2 gap-3">
              <ColourField id="duo-dark" label="Shadows" value={dark} onChange={setDark} />
              <ColourField id="duo-light" label="Highlights" value={light} onChange={setLight} />
            </div>
          )}

          <Field label="Strength" aside={`${strength}%`}>
            <Slider
              min={0}
              max={100}
              value={[strength]}
              onValueChange={([v]) => setStrength(v)}
              aria-label="Filter strength"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {file
              ? 'The swatches are your first picture. Below full strength, the look is blended back toward the original.'
              : 'Add a picture to see each look on it.'}
          </p>
        </>
      }
    />
  )
}
