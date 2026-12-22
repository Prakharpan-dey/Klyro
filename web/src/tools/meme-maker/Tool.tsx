import { useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useRasterPreview } from '@/components/tool/useRasterPreview'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useFileJob } from '@/lib/useFileJob'
import { BOX_WIDTH, type MemeParams } from '@/ops/image/editOps'
import { editRaster } from '@/ops/image/rasterEdit'
import { EditPreview } from '@/components/tool/EditPreview'
import { meta } from './meta'

interface Box {
  id: string
  text: string
  x: number
  y: number
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))

export default function MemeMakerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [top, setTop] = useState('')
  const [bottom, setBottom] = useState('')
  const [uppercase, setUppercase] = useState(true)
  const [size, setSize] = useState(9)
  const [boxes, setBoxes] = useState<Box[]>([])

  const params: MemeParams = {
    top,
    bottom,
    size: size / 100,
    uppercase,
    boxes: boxes.map(({ text, x, y }) => ({ text, x, y })),
  }
  const steps = [{ op: 'meme', params }]
  const file = files.list[0]
  const preview = useRasterPreview(file, steps, 60)
  const src = preview.source
  const hasText = [top, bottom, ...boxes.map((b) => b.text)].some((t) => t.trim())

  const update = (id: string, patch: Partial<Box>) =>
    setBoxes((all) => all.map((b) => (b.id === id ? { ...b, ...patch } : b)))

  const addBox = () =>
    setBoxes((all) => [
      ...all,
      // each new one a little lower, so they do not land on top of each other
      { id: crypto.randomUUID(), text: 'Text', x: 0.5, y: clamp(0.5 + (all.length % 4) * 0.08) },
    ])

  const startDrag = (id: string) => (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const node = event.currentTarget
    const frame = node.parentElement!.getBoundingClientRect()
    node.setPointerCapture(event.pointerId)
    const move = (e: PointerEvent) =>
      update(id, {
        x: clamp((e.clientX - frame.left) / frame.width),
        y: clamp((e.clientY - frame.top) / frame.height),
      })
    const stop = () => {
      node.removeEventListener('pointermove', move)
      node.removeEventListener('pointerup', stop)
      node.removeEventListener('pointercancel', stop)
    }
    node.addEventListener('pointermove', move)
    node.addEventListener('pointerup', stop)
    node.addEventListener('pointercancel', stop)
  }

  const nudge = (box: Box) => (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.05 : 0.01
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const d = moves[event.key]
    if (!d) return
    event.preventDefault()
    update(box.id, { x: clamp(box.x + d[0]), y: clamp(box.y + d[1]) })
  }

  // a handle one line tall, as a share of the picture's height
  const lineShare = src
    ? ((size / 100) * Math.min(src.raster.width, src.raster.height) * 1.3) / src.raster.height
    : 0.1

  const run = () =>
    job.run((progress) =>
      editRaster(
        files.list,
        { steps, format: 'keep' },
        { label: 'Captioning', suffix: '-meme' },
        progress,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      runLabel="MAKE MEME"
      onRun={run}
      canRun={hasText && !preview.error}
      footnote="The text is drawn into the picture · JPEG, PNG and WebP keep their format; other formats come back as JPEG"
      workbench={
        <EditPreview
          file={file}
          preview={preview}
          alt="The meme as it will be saved"
          hint={
            boxes.length
              ? 'Drag a dashed box to move that caption · arrow keys nudge it'
              : undefined
          }
          meta={
            src && (
              <span className="text-local">{`${src.sourceWidth} × ${src.sourceHeight} px`}</span>
            )
          }
          overlay={boxes.map((box, i) => (
            <div
              key={box.id}
              role="application"
              tabIndex={0}
              aria-label={`Caption ${i + 1}, ${box.text || 'empty'}: drag or use arrow keys to move`}
              onPointerDown={startDrag(box.id)}
              onKeyDown={nudge(box)}
              className="absolute -translate-x-1/2 -translate-y-1/2 cursor-move border border-dashed border-primary/80 outline-none hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary"
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${BOX_WIDTH * 100}%`,
                height: `${lineShare * 100}%`,
              }}
            />
          ))}
        />
      }
      settings={
        <>
          <Field label="Top text" htmlFor="meme-top">
            <Textarea
              id="meme-top"
              rows={2}
              value={top}
              onChange={(e) => setTop(e.target.value)}
              placeholder="When the file never leaves your laptop"
            />
          </Field>
          <Field label="Bottom text" htmlFor="meme-bottom">
            <Textarea
              id="meme-bottom"
              rows={2}
              value={bottom}
              onChange={(e) => setBottom(e.target.value)}
              placeholder="Nobody else gets to read it"
            />
          </Field>

          {boxes.map((box, i) => (
            <Field key={box.id} label={`Caption ${i + 1}`} htmlFor={`meme-box-${box.id}`}>
              <div className="flex items-center gap-2">
                <Input
                  id={`meme-box-${box.id}`}
                  value={box.text}
                  onChange={(e) => update(box.id, { text: e.target.value })}
                />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Remove caption ${i + 1}`}
                  onClick={() => setBoxes((all) => all.filter((b) => b.id !== box.id))}
                >
                  <XIcon />
                </Button>
              </div>
            </Field>
          ))}

          <Button variant="outline" onClick={addBox} disabled={!file}>
            <PlusIcon />
            ADD TEXT
          </Button>

          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Size" aside={`${size}%`}>
              <Slider
                min={3}
                max={18}
                value={[size]}
                onValueChange={([v]) => setSize(v)}
                aria-label="Letter height, as a share of the shorter side"
              />
            </Field>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="meme-upper" className="label">
                Uppercase
              </Label>
              <Switch id="meme-upper" checked={uppercase} onCheckedChange={setUppercase} />
            </div>
          </div>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Long lines wrap to fit the width. Press Enter in the top or bottom text to break a line
            yourself. Added captions wrap at a little over half the width.
          </p>
        </>
      }
    />
  )
}
