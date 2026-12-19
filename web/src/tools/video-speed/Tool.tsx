import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useVideoProbe } from '@/components/tool/useVideoProbe'
import { VideoWorkbench } from '@/components/tool/VideoWorkbench'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { formatDuration } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { changeSpeed, MAX_SPEED, MIN_SPEED, speedDuration, speedLabel } from '@/ops/video/extras'
import { meta } from './meta'

const PRESETS = ['0.25', '0.5', '0.75', '1.5', '2', '4']

/** Tenths matter here: 0:07.5 and 0:07.9 are different answers. */
function stamp(seconds: number): string {
  // rounded to the nearest tenth first, so 10.67 s reads 0:10.7 and 9.96 s 0:10.0
  const tenths = Math.round(seconds * 10)
  return `${formatDuration(Math.floor(tenths / 10))}.${tenths % 10}`
}

export default function VideoSpeedTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useVideoProbe(file)
  const probe = state.probe

  const [factor, setFactor] = useState(2)
  const [keepSound, setKeepSound] = useState(true)

  const duration = probe?.durationSec ?? 0
  const soundUsable = Boolean(probe?.hasAudio && probe.canDecodeAudio)
  const withSound = soundUsable && keepSound
  const blocked = state.capability && !state.capability.ok
  const preset = PRESETS.find((p) => Number(p) === factor) ?? ''

  const run = () =>
    job.run(async (progress, signal) => [
      await changeSpeed(file, { factor, keepSound: withSound }, progress, signal),
    ])

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      workbench={
        <VideoWorkbench file={file} state={state}>
          {duration > 0 && (
            <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-soft">
              {stamp(duration)} at {speedLabel(factor)} comes to{' '}
              <span className="text-foreground">{stamp(speedDuration(duration, factor))}</span>
              {withSound ? ', sound included.' : ', without sound.'}
            </p>
          )}
        </VideoWorkbench>
      }
      runLabel="CHANGE SPEED"
      onRun={run}
      canRun={Boolean(file && probe?.canDecodeVideo && factor !== 1 && !blocked)}
      intakeHint="One clip at a time."
      footnote={
        factor === 1
          ? 'At 1× nothing would change'
          : factor > 2
            ? 'Above 60 frames a second, frames are dropped; no screen would show them'
            : 'Slowed footage keeps its frames, so very slow speeds look steppy'
      }
      settings={
        <>
          {blocked && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              {state.capability?.reason}
            </p>
          )}

          <Field label="Preset">
            <Segmented
              label="Speed preset"
              value={preset}
              onChange={(next) => next && setFactor(Number(next))}
              options={PRESETS.map((p) => ({ value: p, label: `${p}×` }))}
            />
          </Field>

          <Field label="Speed" aside={speedLabel(factor)}>
            <Slider
              min={MIN_SPEED}
              max={MAX_SPEED}
              step={0.05}
              value={[factor]}
              onValueChange={([v]) => setFactor(Math.round(v * 100) / 100)}
              aria-label="Speed"
            />
          </Field>

          {soundUsable ? (
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="speed-sound" className="label">
                Keep the sound
              </Label>
              <Switch id="speed-sound" checked={keepSound} onCheckedChange={setKeepSound} />
            </div>
          ) : (
            probe?.hasAudio && (
              <p className="font-sans text-[12.5px] leading-relaxed text-egress">
                This browser cannot decode the sound in this clip, so it will be left out.
              </p>
            )
          )}

          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Sound changes speed the way a tape does: faster is higher, slower is deeper. Voices at
            2× sound like cartoons. If that is not wanted, switch the sound off and the clip comes
            out silent.
          </p>
        </>
      }
    />
  )
}
