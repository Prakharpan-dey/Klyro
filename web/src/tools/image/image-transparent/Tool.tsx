import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import { cornerColour, toHex } from '@/ops/image/pixels'
import { editRaster } from '@/ops/image/rasterEdit'
import { EditPreview } from '@/components/tool/EditPreview'
import { meta } from './meta'

const HEX = /^#?([0-9a-f]{6})$/i

export default function ImageTransparentTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  // a colour the person chose, tied to the picture it was chosen on
  const [picked, setPicked] = useState<{ for: File; colour: string } | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [tolerance, setTolerance] = useState(12)
  const [softness, setSoftness] = useState(8)

  const file = files.list[0]
  // the source does not depend on the steps, so the corner guess is ready before the first preview
  const [colourForSteps, setColourForSteps] = useState('#ffffff')
  const steps = [{ op: 'colorKey', params: { colour: colourForSteps, tolerance, softness } }]
  const preview = useRasterPreview(file, steps)
  const src = preview.source
  const corner = src ? cornerColour(src.raster) : null
  const colour = (picked && picked.for === file ? picked.colour : corner) ?? '#ffffff'
  if (colour !== colourForSteps) setColourForSteps(colour)

  const choose = (hex: string) => file && setPicked({ for: file, colour: hex.toLowerCase() })

  const pickAt = (fx: number, fy: number) => {
    if (!src) return
    const { raster } = src
    const x = Math.min(raster.width - 1, Math.max(0, Math.floor(fx * raster.width)))
    const y = Math.min(raster.height - 1, Math.max(0, Math.floor(fy * raster.height)))
    const i = (y * raster.width + x) * 4
    choose(toHex([raster.data[i], raster.data[i + 1], raster.data[i + 2]]))
    setDraft(null)
  }

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'image/png' },
        { label: 'Clearing', suffix: '-transparent' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="MAKE TRANSPARENT"
      onRun={run}
      canRun={!preview.error}
      footnote="Saved as PNG · made for flat backgrounds like logos, scans and product shots on white, not for cutting people out of photos"
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The first picture with its background cleared"
          hint="Click the picture to pick the colour to clear · the checkerboard shows what is see-through"
          onPick={pickAt}
          meta={
            src && (
              <span className="text-local">{`${src.sourceWidth} × ${src.sourceHeight} px`}</span>
            )
          }
        />
      }
      settings={
        <>
          <Field label="Colour to clear" htmlFor="transparent-hex">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={colour}
                onChange={(e) => {
                  choose(e.target.value)
                  setDraft(null)
                }}
                aria-label="Colour to clear"
                className="h-8 w-10 cursor-pointer border border-input bg-transparent"
              />
              <Input
                id="transparent-hex"
                value={draft ?? colour}
                onChange={(e) => {
                  const v = e.target.value
                  setDraft(v)
                  const m = HEX.exec(v.trim())
                  if (m) choose(`#${m[1]}`)
                }}
                onBlur={() => setDraft(null)}
                spellCheck={false}
                className="w-28 font-mono"
              />
              <Button
                variant="outline"
                className="ml-auto h-8"
                disabled={!corner || colour === corner}
                onClick={() => {
                  setPicked(null)
                  setDraft(null)
                }}
              >
                CORNERS
              </Button>
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Tolerance" aside={`${tolerance}`}>
              <Slider
                min={0}
                max={60}
                value={[tolerance]}
                onValueChange={([v]) => setTolerance(v)}
                aria-label="Tolerance: how close a colour has to be to disappear"
              />
            </Field>
            <Field label="Soft edge" aside={`${softness}`}>
              <Slider
                min={0}
                max={40}
                value={[softness]}
                onValueChange={([v]) => setSoftness(v)}
                aria-label="Softness: how gradually the edge fades"
              />
            </Field>
          </div>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The starting colour is read from the corners of the first picture. Raise the tolerance
            if a halo of background is left behind; raise the soft edge if outlines look jagged.
            Every file in the batch clears the same colour.
          </p>
        </>
      }
    />
  )
}
