import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { splitAudio } from '@/ops/audio/ops'
import { cleanCuts, everyCuts, parseTimes } from '@/ops/audio/time'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

export default function AudioSplitTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const file = files.list[0]
  const state = useDecodedAudio(file)
  const duration = state.pcm ? durationOf(state.pcm) : 0

  const [mode, setMode] = useState<'every' | 'at'>('every')
  const [minutes, setMinutes] = useState('5')
  const [seconds, setSeconds] = useState('0')
  const [typed, setTyped] = useState('')

  const every = (Number(minutes) || 0) * 60 + (Number(seconds) || 0)
  const parsed = parseTimes(typed)
  const cuts = mode === 'every' ? everyCuts(duration, every) : cleanCuts(parsed.times, duration)
  const beyond = mode === 'at' ? parsed.times.filter((t) => t >= duration).length : 0

  useStaleReset(job, [cuts, output.choice])

  const run = () =>
    job.run((progress, signal) => splitAudio(file, cuts, output.choice, progress, signal))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="SPLIT"
      onRun={run}
      canRun={duration > 0 && cuts.length > 0}
      intakeHint="One file: MP3, WAV, M4A, OGG or FLAC."
      footnote={
        duration
          ? cuts.length
            ? `${cuts.length + 1} parts, saved together in one zip`
            : 'No cut points inside the file yet'
          : undefined
      }
      workbench={
        <AudioPreview file={file} state={state} wave={{ height: 120, marks: cuts }}>
          {cuts.length > 0 && (
            <p className="mt-3 font-sans text-[12.5px] leading-relaxed text-soft">
              Cuts at {cuts.slice(0, 8).map(formatStamp).join(', ')}
              {cuts.length > 8 ? ` and ${cuts.length - 8} more` : ''}.
            </p>
          )}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Cut">
            <Segmented
              label="How to cut"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'every', label: 'Every…' },
                { value: 'at', label: 'At times' },
              ]}
            />
          </Field>
          {mode === 'every' ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minutes" htmlFor="split-min">
                <Input
                  id="split-min"
                  type="number"
                  min={0}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="h-9 text-sm"
                />
              </Field>
              <Field label="Seconds" htmlFor="split-sec">
                <Input
                  id="split-sec"
                  type="number"
                  min={0}
                  max={59}
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                  className="h-9 text-sm"
                />
              </Field>
            </div>
          ) : (
            <Field label="Cut points" htmlFor="split-at">
              <Textarea
                id="split-at"
                value={typed}
                placeholder={'1:30\n4:05.5\n12:00'}
                onChange={(e) => setTyped(e.target.value)}
                className="min-h-24 font-mono text-sm"
              />
              <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                One per line, or separated by commas: seconds, m:ss or h:mm:ss
              </p>
              {parsed.bad.length > 0 && (
                <p className="text-[12px] text-egress">Cannot read: {parsed.bad.join(', ')}</p>
              )}
              {beyond > 0 && (
                <p className="text-[12px] text-egress">
                  {beyond} point{beyond === 1 ? ' is' : 's are'} past the end of the file and left
                  out.
                </p>
              )}
            </Field>
          )}
          <OutputFields output={output} />
        </>
      }
    />
  )
}
