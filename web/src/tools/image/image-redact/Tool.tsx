import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/hooks/useRasterPreview'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useFileJob } from '@/hooks/useFileJob'
import { redactSteps, type RedactMode } from '@/ops/image/engine/adjustOps'
import type { Rect } from '@/ops/image/engine/pixels'
import { editRaster } from '@/ops/image/engine/rasterEdit'
import { ComparePreview } from '@/components/tool/ComparePreview'
import { BoxDrawer } from './BoxDrawer'
import { meta } from './meta'

export default function ImageRedactTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  // boxes belong to the picture they were drawn on; a new picture starts clean
  const [drawn, setDrawn] = useState<{ for?: File; boxes: Rect[] }>({ boxes: [] })
  const [mode, setMode] = useState<RedactMode>('fill')
  const [colour, setColour] = useState('#000000')

  const boxes = useMemo(() => (drawn.for === file ? drawn.boxes : []), [drawn, file])
  const steps = useMemo(() => redactSteps(boxes, mode, colour), [boxes, mode, colour])
  const preview = useRasterPreview(file, steps)
  const source = preview.source

  const setBoxes = (next: (list: Rect[]) => Rect[]) => setDrawn({ for: file, boxes: next(boxes) })

  const pixels = (r: Rect) =>
    source
      ? `${Math.round(r.width * source.sourceWidth)} × ${Math.round(r.height * source.sourceHeight)} px`
      : `${Math.round(r.width * 100)} × ${Math.round(r.height * 100)} %`

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Redacting', suffix: '-redacted' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="REDACT"
      onRun={run}
      canRun={boxes.length > 0}
      footnote={
        mode === 'fill'
          ? 'A solid fill replaces the pixels outright: nothing under it can be recovered'
          : 'Fine for faces, weak for text: blurred or pixelated words can sometimes be guessed back. Use a solid fill for names and numbers'
      }
      workbench={
        file ? (
          <ComparePreview
            label="C · Boxes"
            preview={preview}
            hint="Drag on the picture to add a box · the cross removes one"
            overlay={
              <BoxDrawer
                boxes={boxes}
                onAdd={(box) => setBoxes((list) => [...list, box])}
                onRemove={(i) => setBoxes((list) => list.filter((_, j) => j !== i))}
              />
            }
          />
        ) : undefined
      }
      settings={
        <>
          <Field label="Cover with">
            <Segmented
              label="How boxes are covered"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'fill', label: 'Solid' },
                { value: 'pixelate', label: 'Pixelate' },
                { value: 'blur', label: 'Blur' },
              ]}
            />
          </Field>

          {mode === 'fill' && (
            <Field label="Colour" htmlFor="redact-colour" aside={colour}>
              <input
                id="redact-colour"
                type="color"
                value={colour}
                onChange={(e) => setColour(e.target.value)}
                className="h-9 w-full cursor-pointer border border-line bg-transparent"
              />
            </Field>
          )}

          <Field
            label="Boxes"
            aside={
              boxes.length ? (
                <button
                  type="button"
                  onClick={() => setBoxes(() => [])}
                  className="text-dim underline-offset-4 hover:text-foreground hover:underline"
                >
                  Clear all
                </button>
              ) : undefined
            }
          >
            {boxes.length ? (
              <ol className="flex flex-col gap-1">
                {boxes.map((box, i) => (
                  <li
                    key={`${box.x}-${box.y}-${box.width}-${box.height}`}
                    className="flex items-center justify-between gap-3 border border-line-soft px-2 py-1 readout text-[11px] text-soft"
                  >
                    <span>
                      {i + 1}. {pixels(box)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBoxes((list) => list.filter((_, j) => j !== i))}
                      aria-label={`Remove box ${i + 1}`}
                      className="text-dim hover:text-foreground"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="readout text-[11px] text-dim">
                {file ? 'None yet. Drag on the picture to add one.' : 'Add a picture first.'}
              </p>
            )}
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            A solid fill is the only cover that cannot be guessed back. Blur and pixelation are fine
            for faces, but weak for text: short words and numbers can sometimes be worked out from
            the smudge. The saved copy carries no location or camera details. PNG and WebP stay as
            they are; other formats come back as JPEG.
          </p>
        </>
      }
    />
  )
}
