import { useEffect, useState } from 'react'
import { CropFrame } from '@/components/console/CropFrame'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useVideoProbe } from '@/components/tool/useVideoProbe'
import { VideoWorkbench } from '@/components/tool/VideoWorkbench'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFileJob } from '@/lib/useFileJob'
import { clampCrop } from '@/ops/image/geometry'
import {
  CROP_RATIOS,
  cropPixels,
  cropVideo,
  grabFrame,
  ratioBox,
  type CropShape,
  type FractionBox,
  type PixelRect,
  type Size,
} from '@/ops/video/extras'
import { meta } from './meta'

const FULL: FractionBox = { x: 0, y: 0, w: 1, h: 1 }

/**
 * The crop box is the image tool's, drawn over a still taken from the clip.
 * The still is upright, as the clip plays, so the box means the same pixels
 * the encoder will keep.
 */
function useStill(file: File | undefined, at: number | undefined) {
  const [still, setStill] = useState<{ for?: File; image?: File; error?: string }>({})

  useEffect(() => {
    if (!file || at === undefined) return
    let live = true
    grabFrame(file, at)
      .then((blob) => {
        if (live)
          setStill({ for: file, image: new File([blob], 'frame.png', { type: 'image/png' }) })
      })
      .catch((err: unknown) => {
        if (live) {
          setStill({
            for: file,
            error: err instanceof Error ? err.message : 'No frame could be read from this clip',
          })
        }
      })
    return () => {
      live = false
    }
  }, [file, at])

  return still.for === file ? still : {}
}

export default function CropVideoTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useVideoProbe(file)
  const probe = state.probe

  // a second in, past the black frame many recordings open on
  const at = probe?.canDecodeVideo ? Math.min(1, probe.durationSec / 3) : undefined
  const still = useStill(file, at)

  const [shape, setShape] = useState<CropShape>('free')
  const [picked, setPicked] = useState<{ for?: File; box: FractionBox }>({ box: FULL })
  const [size, setSize] = useState<{ for?: File; size?: Size }>({})
  const frameSize = size.for === file ? size.size : undefined
  const box = picked.for === file ? picked.box : FULL
  const ratio = CROP_RATIOS[shape]

  const reshape = (next: CropShape) => {
    setShape(next)
    if (frameSize) setPicked({ for: file, box: ratioBox(frameSize, CROP_RATIOS[next]) })
  }

  const rect = frameSize ? cropPixels(box, frameSize) : undefined
  const whole =
    rect && frameSize && rect.width >= frameSize.width - 1 && rect.height >= frameSize.height - 1
  const blocked = state.capability && !state.capability.ok

  /** the keyboard way to the same box, in the pixels the readout shows */
  const pixelField = (key: keyof PixelRect, label: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`vcrop-${key}`} className="label">
        {label}
      </Label>
      <Input
        id={`vcrop-${key}`}
        type="number"
        inputMode="numeric"
        min={0}
        step={2}
        disabled={!rect}
        value={rect ? rect[key] : ''}
        onChange={(e) => {
          const value = Number(e.target.value)
          if (!frameSize || !Number.isFinite(value)) return
          const { width: W, height: H } = frameSize
          const next = { ...box }
          if (key === 'left') next.x = value / W
          if (key === 'top') next.y = value / H
          if (key === 'width') next.w = value / W
          if (key === 'height') next.h = value / H
          // typing one side of a locked shape moves the other with it
          if (ratio && key === 'width') next.h = (next.w * W) / (H * ratio)
          if (ratio && key === 'height') next.w = (next.h * H * ratio) / W
          setPicked({ for: file, box: clampCrop(next) })
        }}
      />
    </div>
  )

  const run = () =>
    job.run(async (progress, signal) => [await cropVideo(file, rect!, progress, signal)])

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      workbench={
        still.image ? (
          <CropFrame
            file={still.image}
            box={box}
            ratio={ratio}
            onChange={(next) => setPicked({ for: file, box: next })}
            onSize={(next) => {
              setSize({ for: file, size: next })
              // a locked shape is re-fitted once the frame's real size is known
              if (ratio) setPicked({ for: file, box: ratioBox(next, ratio) })
            }}
          />
        ) : (
          <VideoWorkbench file={file} state={state}>
            {still.error && (
              <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-egress">
                {still.error}
              </p>
            )}
          </VideoWorkbench>
        )
      }
      outputLabel={file ? 'D · Output' : undefined}
      runLabel="CROP"
      onRun={run}
      canRun={Boolean(file && rect && !whole && !blocked && probe?.canDecodeVideo)}
      intakeHint="One clip at a time."
      footnote={
        whole
          ? 'The box covers the whole frame; draw it smaller first'
          : 'Sides are rounded to even pixels, which video encoders need'
      }
      settings={
        <>
          {blocked && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              {state.capability?.reason}
            </p>
          )}

          <Field label="Shape">
            <Segmented
              label="Crop shape"
              value={shape}
              onChange={reshape}
              options={[
                { value: 'free', label: 'Free' },
                { value: '1:1', label: '1:1' },
                { value: '4:5', label: '4:5' },
                { value: '9:16', label: '9:16' },
                { value: '16:9', label: '16:9' },
              ]}
            />
          </Field>

          <Field label="Output" aside={rect ? `${rect.width} × ${rect.height} px` : '—'}>
            <p className="font-sans text-[12.5px] leading-relaxed text-soft">
              {rect && frameSize
                ? `From a ${frameSize.width} × ${frameSize.height} frame, starting ${rect.left} px from the left and ${rect.top} px from the top.`
                : 'Drop a clip and a still from it appears with the box over it.'}
            </p>
          </Field>

          <Field label="Exact box" aside="pixels">
            <div className="grid grid-cols-4 gap-2">
              {pixelField('left', 'Left')}
              {pixelField('top', 'Top')}
              {pixelField('width', 'Width')}
              {pixelField('height', 'Height')}
            </div>
          </Field>

          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            The picture is re-encoded at its new size; the sound is kept as it is. 9:16 is the shape
            Reels, Shorts and TikTok expect, 4:5 the tallest a feed post shows in full.
          </p>
        </>
      }
    />
  )
}
