import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/lib/useFileJob'
import { borderLayout, type BorderParams } from '@/ops/image/editOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { ColourInput, EditPreview } from '@/components/tool/EditPreview'
import { meta } from './meta'

/** Until the first picture is read, sizes are shown against a typical photo. */
const FALLBACK_SIDE = 2000

export default function ImageBorderTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  // lengths are what the person set, in pixels of the first picture; they
  // become fractions of the longer side only when the steps are built, so the
  // numbers on screen never drift and the rest of the batch scales to match
  const [padding, setPadding] = useState(60)
  const [border, setBorder] = useState(12)
  const [borderColour, setBorderColour] = useState('#111111')
  const [padMode, setPadMode] = useState<'colour' | 'none'>('colour')
  const [paddingColour, setPaddingColour] = useState('#ffffff')
  const [shadowOn, setShadowOn] = useState(false)
  const [blur, setBlur] = useState(40)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(20)
  const [opacity, setOpacity] = useState(35)

  const file = files.list[0]
  const [side, setSide] = useState(FALLBACK_SIDE)
  const f = (v: number) => v / side
  const params: BorderParams = {
    padding: f(padding),
    border: f(border),
    borderColour,
    paddingColour: padMode === 'colour' ? paddingColour : undefined,
    shadow: shadowOn
      ? { blur: f(blur), x: f(offsetX), y: f(offsetY), opacity: opacity / 100 }
      : undefined,
  }
  const steps = [{ op: 'border', params }]
  const preview = useRasterPreview(file, steps)
  const src = preview.source
  // the first picture's longer side, once it is read
  const L = src ? Math.max(src.sourceWidth, src.sourceHeight) : FALLBACK_SIDE
  if (L !== side) setSide(L)

  const out = src
    ? borderLayout(src.sourceWidth, src.sourceHeight, {
        padding,
        border,
        shadow: shadowOn ? { blur, x: offsetX, y: offsetY } : undefined,
      })
    : null
  const transparent = padMode === 'none' || shadowOn
  const nothing = padding === 0 && border === 0 && !shadowOn

  const lengthSlider = (
    label: string,
    value: number,
    set: (v: number) => void,
    maxShare: number,
    min = 0,
  ) => (
    <Field label={label} aside={`${value} px`}>
      <Slider
        min={Math.min(value, Math.round(min * L))}
        max={Math.max(1, value, Math.round(maxShare * L))}
        step={1}
        value={[value]}
        onValueChange={([v]) => set(v)}
        aria-label={`${label} in pixels`}
      />
    </Field>
  )

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: transparent ? 'image/png' : 'keep' },
        { label: 'Framing', suffix: '-border' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="ADD BORDER"
      onRun={run}
      canRun={!nothing && !!src && side === L && !preview.error}
      footnote={
        transparent
          ? 'Saved as PNG, so the see-through parts stay see-through'
          : 'JPEG, PNG and WebP keep their format; other formats come back as JPEG'
      }
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The first picture with its border"
          meta={out && <span className="text-local">{`${out.width} × ${out.height} px`}</span>}
        />
      }
      settings={
        <>
          <div className="grid grid-cols-2 gap-3">
            {lengthSlider('Padding', padding, setPadding, 0.25)}
            {lengthSlider('Border', border, setBorder, 0.08)}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Border colour">
              <ColourInput value={borderColour} onChange={setBorderColour} label="Border colour" />
            </Field>
            <Field label="Padding">
              <Segmented
                label="Padding fill"
                value={padMode}
                onChange={setPadMode}
                options={[
                  { value: 'colour', label: 'Colour' },
                  { value: 'none', label: 'Clear' },
                ]}
              />
              {padMode === 'colour' && (
                <ColourInput
                  value={paddingColour}
                  onChange={setPaddingColour}
                  label="Padding colour"
                />
              )}
            </Field>
          </div>

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="border-shadow" className="label">
              Drop shadow
            </Label>
            <Switch id="border-shadow" checked={shadowOn} onCheckedChange={setShadowOn} />
          </div>

          {shadowOn && (
            <>
              <div className="grid grid-cols-2 gap-3">
                {lengthSlider('Shadow blur', blur, setBlur, 0.08)}
                <Field label="Shadow strength" aside={`${opacity}%`}>
                  <Slider
                    min={5}
                    max={100}
                    value={[opacity]}
                    onValueChange={([v]) => setOpacity(v)}
                    aria-label="Shadow opacity"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {lengthSlider('Shift right', offsetX, setOffsetX, 0.05, -0.05)}
                {lengthSlider('Shift down', offsetY, setOffsetY, 0.05, -0.05)}
              </div>
            </>
          )}

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Pixel sizes are measured on the first picture. Others in the batch get the same frame in
            proportion to their own size, so a phone photo and a scan come out looking alike.
          </p>
        </>
      }
    />
  )
}
