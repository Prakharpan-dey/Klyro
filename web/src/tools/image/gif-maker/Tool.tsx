import { useEffect, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/hooks/useFileJob'
import {
  delayToFps,
  encodeGif,
  estimateGifBytes,
  fitBox,
  fpsToDelay,
  gifSize,
  MAX_GIF_FRAMES,
  MAX_GIF_WIDTH,
  repeatFor,
  storableDelay,
  type Size,
} from '@/ops/image/formats/gifMake'
import { createCanvas, type Context } from '@/ops/image/engine/pipeline'
import type { Raster } from '@/ops/image/engine/pixels'
import { decodeImage, rasterToCanvas } from '@/ops/image/engine/raster'
import { isThumbnail, useThumbnails, type Thumbnail } from '@/hooks/useThumbnails'
import { meta } from './meta'

type Timing = 'delay' | 'fps'
type Loop = 'forever' | 'times'

/** One picture drawn into a frame of the animation's size, centred over the background. */
async function frameFor(file: File, size: Size, background: string): Promise<Raster> {
  const { raster } = await decodeImage(file)
  const box = fitBox(raster, size)
  const canvas = createCanvas(size.width, size.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context
  ctx.fillStyle = background
  ctx.fillRect(0, 0, size.width, size.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(rasterToCanvas(raster), box.x, box.y, box.width, box.height)
  return {
    data: ctx.getImageData(0, 0, size.width, size.height).data,
    width: size.width,
    height: size.height,
  }
}

export default function GifMakerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const thumbs = useThumbnails(files.list)

  const [timing, setTiming] = useState<Timing>('delay')
  const [delayText, setDelayText] = useState('500')
  const [fpsText, setFpsText] = useState('2')
  const [loop, setLoop] = useState<Loop>('forever')
  const [times, setTimes] = useState('3')
  const [widthText, setWidthText] = useState('')
  const [background, setBackground] = useState('#ffffff')

  const ready = files.list.map((f) => thumbs.get(f)).filter(isThumbnail) as Thumbnail[]
  const loaded = files.list.length > 0 && ready.length === files.list.length
  const failed = files.list.filter((f) => {
    const e = thumbs.get(f)
    return e && !isThumbnail(e)
  })
  const first = ready.length && isThumbnail(thumbs.get(files.list[0])) ? ready[0] : null

  const delay =
    timing === 'delay' ? storableDelay(Number(delayText)) : fpsToDelay(Number(fpsText) || 1)
  // one speed, two ways of writing it: switching carries the current value across
  const switchTiming = (next: Timing) => {
    if (next === timing) return
    if (next === 'fps') setFpsText(String(delayToFps(delay)))
    else setDelayText(String(delay))
    setTiming(next)
  }
  const autoWidth = first ? Math.min(first.width, 480) : 480
  const width = Math.max(16, Math.min(MAX_GIF_WIDTH, Math.round(Number(widthText)) || autoWidth))
  const size = first ? gifSize(first, width) : null
  const count = files.list.length
  const tooMany = count > MAX_GIF_FRAMES
  const repeat = repeatFor(loop === 'forever' ? 'forever' : Math.max(1, Number(times) || 1))

  // the preview plays the thumbnails at the chosen speed
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!loaded || ready.length < 2) return
    const timer = setInterval(() => setShown((i) => i + 1), delay)
    return () => clearInterval(timer)
  }, [loaded, ready.length, delay])
  const frame = ready.length ? ready[shown % ready.length] : null

  const run = () =>
    job.run(async (progress, signal) => {
      if (!size) throw new Error('The pictures are still being read.')
      const list = files.list
      async function* frames() {
        for (const [i, file] of list.entries()) {
          if (signal.aborted) throw new Error('Stopped.')
          progress(i, list.length + 1, file.name)
          yield await frameFor(file, size!, background)
        }
      }
      const bytes = await encodeGif(frames(), { delay, repeat }, async (done) => {
        // let the progress bar and stop button breathe between frames
        if (done % 2 === 0) await new Promise((r) => setTimeout(r, 0))
      })
      progress(list.length, list.length + 1, 'Finishing')
      return [
        {
          file: new File([bytes as BlobPart], 'animation.gif', { type: 'image/gif' }),
          sourceName: list[0].name,
          sourceSize: list.reduce((n, f) => n + f.size, 0),
          width: size.width,
          height: size.height,
          note: `${list.length} frames · ${delay} ms each`,
        },
      ]
    })

  const workbench =
    count > 0 ? (
      <Panel
        label="C · Preview"
        meta={
          size ? (
            <span className="text-foreground">
              {size.width} × {size.height} px · about {formatBytes(estimateGifBytes(size, count))}
            </span>
          ) : (
            <span className="text-dim">Reading…</span>
          )
        }
      >
        {size && frame && (
          <div className="mt-3.5 flex justify-center">
            <div
              className="relative max-w-full border border-line-soft"
              style={{
                aspectRatio: `${size.width} / ${size.height}`,
                width: `min(100%, ${size.width}px, ${(420 * size.width) / size.height}px)`,
                background,
              }}
            >
              <img
                src={frame.url}
                alt={`Frame ${(shown % ready.length) + 1} of ${ready.length}`}
                className="absolute inset-0 size-full object-contain"
                draggable={false}
              />
            </div>
          </div>
        )}
        {size && (
          <p className="mt-3 font-sans text-[12.5px] text-soft">
            <span className="text-foreground">
              {count} frame{count === 1 ? '' : 's'}
            </span>
            , {delay} ms each ({delayToFps(delay)} fps), {((count * delay) / 1000).toFixed(1)} s a
            play,{' '}
            {loop === 'forever'
              ? 'looping forever'
              : `played ${Math.max(1, Number(times) || 1)} time${(Number(times) || 1) > 1 ? 's' : ''}`}
            . The size is a rough guess; flat graphics come out much smaller than photos.
          </p>
        )}
        {failed.length > 0 && (
          <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
            {failed.map((f) => f.name).join(', ')} could not be read as a picture. Remove{' '}
            {failed.length === 1 ? 'it' : 'them'} to go on.
          </p>
        )}
        {tooMany && (
          <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
            Up to {MAX_GIF_FRAMES} pictures per GIF; remove {count - MAX_GIF_FRAMES}.
          </p>
        )}
      </Panel>
    ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      sortable
      cancellable
      compareSizes={false}
      workbench={workbench}
      runLabel="MAKE GIF"
      onRun={run}
      canRun={loaded && !tooMany && count >= 1}
      intakeHint="Pictures in the order they should play. Drag to reorder."
      footnote="Each frame gets its own 256-colour palette, so photos keep their colour"
      settings={
        <>
          <Field label="Speed">
            <Segmented
              label="Set speed by"
              value={timing}
              onChange={switchTiming}
              options={[
                { value: 'delay', label: 'Delay' },
                { value: 'fps', label: 'Frame rate' },
              ]}
            />
          </Field>

          {timing === 'delay' ? (
            <Field label="Each frame shows for" htmlFor="gif-delay" aside="ms">
              <Input
                id="gif-delay"
                type="number"
                inputMode="numeric"
                min={20}
                step={10}
                value={delayText}
                onChange={(e) => setDelayText(e.target.value)}
              />
            </Field>
          ) : (
            <Field label="Frames per second" htmlFor="gif-fps" aside={`${delay} ms`}>
              <Input
                id="gif-fps"
                type="number"
                inputMode="decimal"
                min={0.1}
                max={50}
                step={1}
                value={fpsText}
                onChange={(e) => setFpsText(e.target.value)}
              />
            </Field>
          )}

          <Field label="Loop">
            <Segmented
              label="Loop"
              value={loop}
              onChange={setLoop}
              options={[
                { value: 'forever', label: 'Forever' },
                { value: 'times', label: 'Set times' },
              ]}
            />
          </Field>

          {loop === 'times' && (
            <Field label="Play" htmlFor="gif-times" aside="times">
              <Input
                id="gif-times"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={times}
                onChange={(e) => setTimes(e.target.value)}
              />
            </Field>
          )}

          <Field label="Width" htmlFor="gif-width" aside={`px · up to ${MAX_GIF_WIDTH}`}>
            <Input
              id="gif-width"
              type="number"
              inputMode="numeric"
              min={16}
              max={MAX_GIF_WIDTH}
              placeholder={String(autoWidth)}
              value={widthText}
              onChange={(e) => setWidthText(e.target.value)}
            />
          </Field>

          <Field label="Background" htmlFor="gif-background" aside={background}>
            <input
              id="gif-background"
              type="color"
              value={background}
              onChange={(e) => setBackground(e.target.value)}
              className="h-9 w-full cursor-pointer border border-input bg-transparent"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The first picture sets the shape. Others are fitted inside it, centred, with the
            background showing around them. GIF counts time in hundredths of a second, and browsers
            slow anything under 20 ms right down, so delays are rounded to suit.
          </p>
        </>
      }
    />
  )
}
