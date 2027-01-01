import { useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/hooks/useFileJob'
import { percentChanged } from '@/ops/image/edit/combine'
import { baseName } from '@/ops/names'
import { createCanvas } from '@/ops/image/engine/pipeline'
import { diff, type Raster } from '@/ops/image/engine/pixels'
import { decodeImage, encodeImage, rasterToCanvas } from '@/ops/image/engine/raster'
import { isThumbnail, useThumbnails } from '@/hooks/useThumbnails'
import { meta } from './meta'

type View = 'slider' | 'difference'

interface Pair {
  a: File
  b: File
  first?: Raster
  second?: Raster
  error?: string
}

/** Redraws a picture at another size; only used when the user asks to match sizes. */
function resized(img: Raster, width: number, height: number): Raster {
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(rasterToCanvas(img), 0, 0, width, height)
  return { data: ctx.getImageData(0, 0, width, height).data, width, height }
}

export default function ImageCompareTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [a, b] = files.list
  const pair = useMemo(() => (a && b ? [a, b] : []), [a, b])
  const thumbs = useThumbnails(pair, 1400)
  const ta = a ? thumbs.get(a) : undefined
  const tb = b ? thumbs.get(b) : undefined

  const [view, setView] = useState<View>('slider')
  const [split, setSplit] = useState(50)
  const [threshold, setThreshold] = useState(0)
  const [highlight, setHighlight] = useState('#ff2d55')
  const [scale, setScale] = useState(false)
  const [decoded, setDecoded] = useState<Pair | null>(null)

  useEffect(() => {
    if (!a || !b) return
    let live = true
    Promise.all([decodeImage(a), decodeImage(b)])
      .then(([da, db]) => live && setDecoded({ a, b, first: da.raster, second: db.raster }))
      .catch(
        () =>
          live &&
          setDecoded({
            a,
            b,
            error: 'One of the two pictures could not be read. Try another file.',
          }),
      )
    return () => {
      live = false
    }
  }, [a, b])

  const current = decoded && decoded.a === a && decoded.b === b ? decoded : null
  const first = current?.first
  const second = current?.second
  const sameSize = first && second && first.width === second.width && first.height === second.height

  const matched = useMemo(() => {
    if (!first || !second) return null
    if (first.width === second.width && first.height === second.height) return second
    return scale ? resized(second, first.width, first.height) : null
  }, [first, second, scale])

  const t = useDeferredValue(threshold)
  const h = useDeferredValue(highlight)
  const result = useMemo(
    () => (first && matched ? diff(first, matched, t, h) : null),
    [first, matched, t, h],
  )

  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !result) return
    canvas.width = result.image.width
    canvas.height = result.image.height
    const image = new ImageData(
      result.image.data as Uint8ClampedArray<ArrayBuffer>,
      result.image.width,
      result.image.height,
    )
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [result, view])

  const dragging = useRef(false)
  const moveDivider = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setSplit(Math.round(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100))))
  }

  const run = () =>
    job.run(async () => {
      if (!result || !a || !b) throw new Error('Add two pictures of the same size first.')
      const blob = await encodeImage(result.image, 'image/png')
      return [
        {
          file: new File([blob], `${baseName(a.name)}-vs-${baseName(b.name)}-diff.png`, {
            type: 'image/png',
          }),
          sourceName: a.name,
          sourceSize: a.size + b.size,
          width: result.image.width,
          height: result.image.height,
          note: `${percentChanged(result.changed, result.image.width * result.image.height)} changed`,
        },
      ]
    })

  const total = first ? first.width * first.height : 0
  const extra = files.list.length - 2

  const workbench =
    a && b ? (
      <Panel
        label="C · Compare"
        meta={
          result ? (
            <span className={result.changed ? 'text-egress' : 'text-local'}>
              {percentChanged(result.changed, total)} changed
            </span>
          ) : current?.error ? (
            <span className="text-destructive">Unreadable</span>
          ) : first ? (
            <span className="text-dim">Sizes differ</span>
          ) : (
            <span className="text-dim">Reading…</span>
          )
        }
      >
        <div className="mt-3.5 flex flex-col gap-3">
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'slider', label: 'Slider' },
              { value: 'difference', label: 'Difference' },
            ]}
            className="max-w-xs"
          />

          {view === 'slider' && isThumbnail(ta) && isThumbnail(tb) && (
            <>
              <div className="flex justify-center">
                <div
                  className="relative max-w-full cursor-ew-resize touch-none overflow-hidden select-none"
                  style={{
                    aspectRatio: `${ta.width} / ${ta.height}`,
                    width: `min(100%, ${(480 * ta.width) / ta.height}px)`,
                  }}
                  onPointerDown={(e) => {
                    dragging.current = true
                    e.currentTarget.setPointerCapture(e.pointerId)
                    moveDivider(e)
                  }}
                  onPointerMove={(e) => dragging.current && moveDivider(e)}
                  onPointerUp={() => (dragging.current = false)}
                >
                  <img
                    src={ta.url}
                    alt={`First: ${a.name}`}
                    draggable={false}
                    className="absolute inset-0 size-full"
                  />
                  <img
                    src={tb.url}
                    alt={`Second: ${b.name}`}
                    draggable={false}
                    className={`absolute inset-0 size-full ${scale || sameSize ? '' : 'object-contain'}`}
                    style={{ clipPath: `inset(0 0 0 ${split}%)` }}
                  />
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary"
                    style={{ left: `${split}%` }}
                  />
                  <span className="pointer-events-none absolute top-2 left-2 bg-black/60 px-1.5 py-0.5 readout text-white">
                    1
                  </span>
                  <span className="pointer-events-none absolute top-2 right-2 bg-black/60 px-1.5 py-0.5 readout text-white">
                    2
                  </span>
                </div>
              </div>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[split]}
                onValueChange={([v]) => setSplit(v)}
                aria-label="Divider position"
              />
            </>
          )}

          {view === 'difference' && result && (
            <div className="flex justify-center">
              <canvas
                ref={canvasRef}
                role="img"
                aria-label="Difference map"
                className="max-w-full"
                style={{
                  aspectRatio: `${result.image.width} / ${result.image.height}`,
                  width: `min(100%, ${(480 * result.image.width) / result.image.height}px)`,
                }}
              />
            </div>
          )}

          {result && (
            <p className="font-sans text-[12.5px] text-soft">
              {result.changed === 0 ? (
                <span className="text-local">
                  No pixels differ{threshold ? ' past the threshold' : ''}.
                </span>
              ) : (
                <>
                  <span className="text-foreground">
                    {result.changed.toLocaleString()} of {total.toLocaleString()} pixels
                  </span>{' '}
                  ({percentChanged(result.changed, total)}) differ
                  {threshold ? ` by more than ${threshold}` : ''}.
                </>
              )}
            </p>
          )}

          {first && second && !sameSize && (
            <div className="flex flex-col gap-2 border border-line-soft p-3">
              {scale ? (
                <p className="font-sans text-[12.5px] text-soft">
                  The second picture ({second.width}×{second.height}) was scaled to {first.width}×
                  {first.height} to match the first before comparing.
                </p>
              ) : (
                <p className="font-sans text-[12.5px] text-egress">
                  The pictures are different sizes: {first.width}×{first.height} and {second.width}×
                  {second.height}. A pixel comparison needs them to match.
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="compare-scale" className="label">
                  Scale the second to the first
                </Label>
                <Switch id="compare-scale" checked={scale} onCheckedChange={setScale} />
              </div>
            </div>
          )}

          {current?.error && (
            <p role="alert" className="font-sans text-[12.5px] text-destructive">
              {current.error}
            </p>
          )}
        </div>
      </Panel>
    ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      sortable
      compareSizes={false}
      workbench={workbench}
      runLabel="SAVE DIFFERENCE MAP"
      onRun={run}
      canRun={Boolean(result)}
      intakeHint="Two pictures: the first is the reference."
      footnote="The map is the first picture, faded, with every changed pixel painted over"
      settings={
        <>
          {files.list.length < 2 && (
            <p className="font-sans text-[12.5px] leading-relaxed text-dim">
              Add {2 - files.list.length} more picture{files.list.length === 0 ? 's' : ''}.
            </p>
          )}
          {extra > 0 && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              Only the first two are compared; remove {extra} to change which.
            </p>
          )}

          <Field label="Threshold" aside={threshold}>
            <Slider
              min={0}
              max={128}
              step={1}
              value={[threshold]}
              onValueChange={([v]) => setThreshold(v)}
              aria-label="Threshold"
            />
          </Field>
          <p className="-mt-3 font-sans text-[12px] leading-relaxed text-faint">
            0 counts every change. Around 10 to 20 ignores the speckle JPG compression leaves
            behind.
          </p>

          <Field label="Highlight" htmlFor="compare-highlight" aside={highlight}>
            <input
              id="compare-highlight"
              type="color"
              value={highlight}
              onChange={(e) => setHighlight(e.target.value)}
              className="h-9 w-full cursor-pointer border border-input bg-transparent"
            />
          </Field>
        </>
      }
    />
  )
}
