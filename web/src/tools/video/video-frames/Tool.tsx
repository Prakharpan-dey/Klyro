import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useVideoProbe } from '@/hooks/useVideoProbe'
import { VideoWorkbench } from '@/components/tool/VideoWorkbench'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { useFileJob } from '@/hooks/useFileJob'
import {
  everyTimes,
  extractFrames,
  MAX_FRAMES,
  parseStamps,
  type FrameFormat,
} from '@/ops/video/extras'
import { FrameStrip } from './FrameStrip'
import { meta } from './meta'

type Mode = 'every' | 'at'

export default function VideoFramesTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useVideoProbe(file)
  const probe = state.probe
  const duration = probe?.durationSec ?? 0

  const [mode, setMode] = useState<Mode>('every')
  const [interval, setGap] = useState('2')
  const [stamps, setStamps] = useState('0:01, 0:05')
  const [cap, setCap] = useState('50')
  const [format, setFormat] = useState<FrameFormat>('png')
  const [quality, setQuality] = useState(0.9)

  const max = Math.min(MAX_FRAMES, Math.max(1, Math.floor(Number(cap)) || 1))
  const plan =
    mode === 'every'
      ? { ...everyTimes(duration, Number(interval), max), rejected: [] as string[] }
      : parseStamps(stamps, duration, max)
  const count = plan.times.length
  const intervalBad = mode === 'every' && !(Number(interval) >= 0.04)

  const run = () =>
    job.run(async (progress, signal) => [
      await extractFrames(file, { times: plan.times, format, quality }, progress, signal),
    ])

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      workbench={
        <VideoWorkbench file={file} state={state}>
          {file && duration > 0 && probe?.canDecodeVideo && (
            <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-soft">
              <span className="text-foreground">
                {count} frame{count === 1 ? '' : 's'}
              </span>{' '}
              as {format.toUpperCase()}
              {count > 1 ? ', in one zip' : count === 1 ? ', saved directly' : ''}
              {plan.cut > 0 &&
                `; ${plan.cut} more ${plan.cut === 1 ? 'was' : 'were'} left off by the limit`}
              .
            </p>
          )}
          {file && probe?.canDecodeVideo && <FrameStrip file={file} times={plan.times} />}
        </VideoWorkbench>
      }
      runLabel="SAVE FRAMES"
      onRun={run}
      canRun={Boolean(file && probe?.canDecodeVideo && count > 0 && !intervalBad)}
      intakeHint="One clip at a time."
      footnote={
        count > 1
          ? 'Frames are full size, named by the moment they come from'
          : 'A single frame downloads as the picture itself'
      }
      settings={
        <>
          <Field label="Which frames">
            <Segmented
              label="Which frames"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'every', label: 'Every few seconds' },
                { value: 'at', label: 'At set moments' },
              ]}
            />
          </Field>

          {mode === 'every' ? (
            <Field label="Every" htmlFor="frames-interval" aside="seconds">
              <Input
                id="frames-interval"
                type="number"
                inputMode="decimal"
                min={0.04}
                step={0.5}
                value={interval}
                onChange={(e) => setGap(e.target.value)}
                aria-invalid={intervalBad}
              />
              {intervalBad && (
                <p className="font-sans text-[12.5px] leading-relaxed text-egress">
                  At least 0.04 s, one frame at 25 fps
                </p>
              )}
            </Field>
          ) : (
            <Field label="Moments" htmlFor="frames-stamps" aside="e.g. 0:12, 1:05.5, 90">
              <Textarea
                id="frames-stamps"
                rows={3}
                value={stamps}
                onChange={(e) => setStamps(e.target.value)}
                aria-invalid={plan.rejected.length > 0}
              />
              {duration > 0 && plan.rejected.length > 0 && (
                <p className="font-sans text-[12.5px] leading-relaxed text-egress">
                  Skipped {plan.rejected.join(', ')}: not a time inside this clip
                </p>
              )}
            </Field>
          )}

          <Field label="At most" htmlFor="frames-cap" aside={`up to ${MAX_FRAMES}`}>
            <Input
              id="frames-cap"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_FRAMES}
              value={cap}
              onChange={(e) => setCap(e.target.value)}
            />
          </Field>

          <Field label="Format">
            <Segmented
              label="Image format"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'jpg', label: 'JPG' },
              ]}
            />
          </Field>

          {format === 'jpg' && (
            <Field label="Quality" aside={`${Math.round(quality * 100)}`}>
              <Slider
                min={0.5}
                max={1}
                step={0.01}
                value={[quality]}
                onValueChange={([v]) => setQuality(v)}
                aria-label="JPG quality"
              />
            </Field>
          )}

          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            PNG keeps every pixel exactly and is several times larger; JPG at 90 looks the same to
            most eyes. Each frame is the one on screen at that moment, upright as the clip plays.
          </p>
        </>
      }
    />
  )
}
