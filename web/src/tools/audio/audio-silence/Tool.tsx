import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ReadoutRow } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { detectSilence } from '@/ops/audio/edit'
import { silenceAudio } from '@/ops/audio/ops'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

export default function AudioSilenceTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)

  const [thresholdDb, setThresholdDb] = useState(-45)
  const [minSeconds, setMinSeconds] = useState(0.8)
  const [padSeconds, setPadSeconds] = useState(0.15)

  // the same detection the run uses, so the shading is exactly what will go
  const plan = useMemo(() => {
    if (!state.pcm) return undefined
    const found = detectSilence(state.pcm, { thresholdDb, minSeconds })
    const ranges = found
      .map((r) => ({ start: r.start + padSeconds, end: r.end - padSeconds }))
      .filter((r) => r.end > r.start)
    const removed = ranges.reduce((n, r) => n + r.end - r.start, 0)
    return { ranges, removed, duration: durationOf(state.pcm) }
  }, [state.pcm, thresholdDb, minSeconds, padSeconds])

  useStaleReset(job, [thresholdDb, minSeconds, padSeconds, output.choice])

  const run = () =>
    job.run((progress, signal) =>
      silenceAudio(
        files.list,
        { thresholdDb, minSeconds, padSeconds },
        output.choice,
        progress,
        signal,
      ),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="REMOVE SILENCE"
      onRun={run}
      intakeHint="Voice recordings work best. Several files at once is fine."
      footnote={
        plan
          ? plan.ranges.length
            ? `${plan.ranges.length} gap${plan.ranges.length === 1 ? '' : 's'} in the previewed file`
            : 'No silence that long in the previewed file'
          : undefined
      }
      workbench={
        <AudioPreview
          file={file}
          state={state}
          files={files.list}
          onPick={setPick}
          wave={{ shaded: plan?.ranges }}
        >
          {plan && (
            <>
              <ReadoutRow label="To remove" value={formatStamp(plan.removed)} />
              <ReadoutRow label="New length" value={formatStamp(plan.duration - plan.removed)} />
            </>
          )}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Quieter than" aside={`${thresholdDb} dB`}>
            <Slider
              min={-70}
              max={-20}
              step={1}
              value={[thresholdDb]}
              onValueChange={([v]) => setThresholdDb(v)}
              aria-label="Silence threshold"
            />
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              Raise it if room noise or hiss is being kept; lower it if quiet words are being cut
            </p>
          </Field>
          <Field label="For at least" aside={`${minSeconds.toFixed(1)} s`}>
            <Slider
              min={0.2}
              max={5}
              step={0.1}
              value={[minSeconds]}
              onValueChange={([v]) => setMinSeconds(v)}
              aria-label="Shortest gap to remove"
            />
          </Field>
          <Field label="Keep either side" aside={`${padSeconds.toFixed(2)} s`}>
            <Slider
              min={0}
              max={0.5}
              step={0.05}
              value={[padSeconds]}
              onValueChange={([v]) => setPadSeconds(v)}
              aria-label="Silence kept either side"
            />
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              A little of each gap stays, so sentences do not run into each other
            </p>
          </Field>
          <OutputFields output={output} />
        </>
      }
    />
  )
}
