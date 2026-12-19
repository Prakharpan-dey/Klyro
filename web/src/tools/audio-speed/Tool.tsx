import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { ReadoutRow } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/lib/useFileJob'
import { speedAudio } from '@/ops/audio/ops'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../audio-trim/AudioPreview'
import { OutputFields } from '../audio-trim/OutputFields'
import { useOutputChoice } from '../audio-trim/useOutputChoice'
import { useDecodedAudio } from '../audio-trim/useDecodedAudio'
import { meta } from './meta'

const PRESETS = ['0.5', '0.75', '1.25', '1.5', '2']

/** In semitones: twelve to an octave, and doubling the speed is one octave. */
const semitones = (factor: number) => 12 * Math.log2(factor)

export default function AudioSpeedTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)
  const duration = state.pcm ? durationOf(state.pcm) : 0
  const [factor, setFactor] = useState(1.5)

  const shift = semitones(factor)
  const run = () =>
    job.run((progress, signal) => speedAudio(files.list, factor, output.choice, progress, signal))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="CHANGE SPEED"
      onRun={run}
      canRun={factor !== 1}
      intakeHint="One file or several; each gets the same speed."
      workbench={
        <AudioPreview file={file} state={state} files={files.list} onPick={setPick}>
          {duration > 0 && <ReadoutRow label="New length" value={formatStamp(duration / factor)} />}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Speed" aside={`${factor.toFixed(2)}×`}>
            <Slider
              min={0.5}
              max={2}
              step={0.05}
              value={[factor]}
              onValueChange={([v]) => setFactor(Math.round(v * 100) / 100)}
              aria-label="Speed"
            />
            <Segmented
              label="Speed presets"
              value={PRESETS.includes(String(factor)) ? String(factor) : ''}
              onChange={(v) => setFactor(Number(v))}
              options={PRESETS.map((p) => ({ value: p, label: `${p}×` }))}
            />
          </Field>
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            The pitch changes with the speed, like a tape played fast or slow: faster sounds higher,
            slower sounds deeper.{' '}
            {factor !== 1 && (
              <span className="text-foreground">
                At {factor.toFixed(2)}× that is {Math.abs(shift).toFixed(1)} semitones{' '}
                {shift > 0 ? 'up' : 'down'}.
              </span>
            )}
          </p>
          <OutputFields output={output} />
        </>
      }
    />
  )
}
