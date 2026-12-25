import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { fadeAudio } from '@/ops/audio/ops'
import { durationOf } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

export default function AudioFadeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)
  const duration = state.pcm ? durationOf(state.pcm) : 0

  const [fadeIn, setFadeIn] = useState(2)
  const [fadeOut, setFadeOut] = useState(3)

  useStaleReset(job, [fadeIn, fadeOut, output.choice])

  const run = () =>
    job.run((progress, signal) =>
      fadeAudio(files.list, { fadeIn, fadeOut }, output.choice, progress, signal),
    )

  // the two fades drawn as shaded ends, so their reach is visible on the file
  const shaded = duration
    ? [
        ...(fadeIn ? [{ start: 0, end: Math.min(fadeIn, duration) }] : []),
        ...(fadeOut ? [{ start: Math.max(0, duration - fadeOut), end: duration }] : []),
      ]
    : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="FADE"
      onRun={run}
      canRun={fadeIn > 0 || fadeOut > 0}
      intakeHint="One file or several; each gets the same fades."
      workbench={
        <AudioPreview
          file={file}
          state={state}
          files={files.list}
          onPick={setPick}
          wave={{ shaded }}
        >
          {duration > 0 && fadeIn + fadeOut > duration && (
            <p className="mt-3 font-sans text-[12px] text-egress">
              The fades are longer than the file, so they meet in the middle.
            </p>
          )}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Fade in" aside={fadeIn ? `${fadeIn.toFixed(1)} s` : 'off'}>
            <Slider
              min={0}
              max={15}
              step={0.5}
              value={[fadeIn]}
              onValueChange={([v]) => setFadeIn(v)}
              aria-label="Fade-in length"
            />
          </Field>
          <Field label="Fade out" aside={fadeOut ? `${fadeOut.toFixed(1)} s` : 'off'}>
            <Slider
              min={0}
              max={15}
              step={0.5}
              value={[fadeOut]}
              onValueChange={([v]) => setFadeOut(v)}
              aria-label="Fade-out length"
            />
          </Field>
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            The shaded ends of the waveform are where the sound rises and falls. Set either one to
            zero to leave that end as it is.
          </p>
          <OutputFields output={output} />
        </>
      }
    />
  )
}
