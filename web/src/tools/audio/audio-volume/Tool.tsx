import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ReadoutRow } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { gainToDb, peakOf } from '@/ops/audio/edit'
import { volumeAudio } from '@/ops/audio/ops'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

const signed = (db: number) => `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`

export default function AudioVolumeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)

  const [mode, setMode] = useState<'gain' | 'normalize'>('gain')
  const [db, setDb] = useState(6)
  const [peakDb, setPeakDb] = useState(-1)

  const peak = useMemo(() => (state.pcm ? gainToDb(peakOf(state.pcm)) : undefined), [state.pcm])
  const after =
    peak === undefined || peak === -Infinity ? undefined : mode === 'gain' ? peak + db : peakDb
  const clips = mode === 'gain' && after !== undefined && after > 0

  useStaleReset(job, [mode, mode === 'gain' ? db : peakDb, output.choice])

  const run = () =>
    job.run((progress, signal) =>
      volumeAudio(
        files.list,
        mode === 'gain' ? { mode, db } : { mode, peakDb },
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
      runLabel={mode === 'gain' ? 'APPLY' : 'NORMALISE'}
      onRun={run}
      canRun={mode === 'normalize' || db !== 0}
      intakeHint="One file or several; each gets the same change."
      workbench={
        <AudioPreview file={file} state={state} files={files.list} onPick={setPick}>
          {after !== undefined && (
            <>
              <ReadoutRow
                label="Peak after"
                value={
                  <span className={clips ? 'text-egress' : undefined}>
                    {clips ? 'over 0 dBFS, clips' : `${after.toFixed(1)} dBFS`}
                  </span>
                }
              />
              {mode === 'normalize' && peak !== undefined && (
                <ReadoutRow label="Change" value={signed(peakDb - peak)} />
              )}
            </>
          )}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Mode">
            <Segmented
              label="Volume mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'gain', label: 'By decibels' },
                { value: 'normalize', label: 'Normalise' },
              ]}
            />
          </Field>
          {mode === 'gain' ? (
            <Field label="Change" aside={signed(db)}>
              <Slider
                min={-20}
                max={20}
                step={0.5}
                value={[db]}
                onValueChange={([v]) => setDb(v)}
                aria-label="Volume change in decibels"
              />
              <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                +6 dB is about twice as loud to the ear, −6 dB about half
              </p>
            </Field>
          ) : (
            <Field label="Peak level" aside={`${peakDb.toFixed(1)} dBFS`}>
              <Slider
                min={-12}
                max={0}
                step={0.5}
                value={[peakDb]}
                onValueChange={([v]) => setPeakDb(v)}
                aria-label="Target peak level"
              />
              <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                The loudest moment lands here; −1 dBFS leaves room for MP3 and AAC encoders
              </p>
            </Field>
          )}
          {clips && (
            <p className="font-sans text-[12px] leading-relaxed text-egress">
              This boost pushes the loudest parts past full scale, and they will be clipped. Lower
              it, or normalise instead.
            </p>
          )}
          <OutputFields output={output} />
        </>
      }
    />
  )
}
