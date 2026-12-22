import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import {
  ADJUST_KEYS,
  adjustmentSteps,
  isNeutral,
  NEUTRAL,
  type AdjustKey,
  type AdjustValues,
} from '@/ops/image/adjustOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { meta } from './meta'
import { ComparePreview } from '@/components/tool/ComparePreview'

const LABELS: Record<AdjustKey, string> = {
  brightness: 'Brightness',
  contrast: 'Contrast',
  saturation: 'Saturation',
  exposure: 'Exposure',
  warmth: 'Warmth',
  hue: 'Hue',
}

export default function ImageAdjustTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [values, setValues] = useState<AdjustValues>(NEUTRAL)
  const steps = useMemo(() => adjustmentSteps(values), [values])
  const file = files.list[0]
  const preview = useRasterPreview(file, steps)
  const neutral = isNeutral(values)

  const set = (key: AdjustKey, value: number) => setValues((v) => ({ ...v, [key]: value }))

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Adjusting', suffix: '-adjusted' },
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
      canRun={!neutral && !preview.error}
      footnote="PNG and WebP stay as they are; other formats come back as JPEG"
      workbench={
        file ? <ComparePreview label="C · Preview" preview={preview} compare /> : undefined
      }
      settings={
        <>
          {ADJUST_KEYS.map((key) => {
            const isHue = key === 'hue'
            const value = values[key]
            return (
              <Field
                key={key}
                label={LABELS[key]}
                aside={
                  <span className="flex items-baseline gap-2">
                    {value > 0 ? `+${value}` : value}
                    {isHue ? '°' : ''}
                    <button
                      type="button"
                      onClick={() => set(key, 0)}
                      disabled={!value}
                      aria-label={`Reset ${LABELS[key].toLowerCase()}`}
                      className="text-dim underline-offset-4 hover:text-foreground hover:underline disabled:invisible"
                    >
                      reset
                    </button>
                  </span>
                }
              >
                <Slider
                  min={isHue ? -180 : -100}
                  max={isHue ? 180 : 100}
                  value={[value]}
                  onValueChange={([v]) => set(key, v)}
                  aria-label={LABELS[key]}
                />
              </Field>
            )
          })}

          <button
            type="button"
            onClick={() => setValues(NEUTRAL)}
            disabled={neutral}
            className="self-start readout text-[11px] text-dim underline-offset-4 hover:text-foreground hover:underline disabled:opacity-40 disabled:hover:no-underline"
          >
            Reset all
          </button>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Every picture in the batch gets the same settings. Exposure scales the light the way a
            camera would, brightness lifts everything evenly; warmth pushes toward amber or blue.
          </p>
        </>
      }
    />
  )
}
