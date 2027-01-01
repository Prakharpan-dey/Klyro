import { useRef, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { trimAudio } from '@/ops/audio/ops'
import { parseTime } from '@/ops/audio/time'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { meta } from './meta'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'

/** A time box that takes "1:05.3" or "65.3" and only commits what it can read. */
function TimeInput({
  id,
  value,
  onCommit,
  disabled,
}: {
  id: string
  value: number
  onCommit: (seconds: number) => void
  disabled?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const t = parseTime(draft)
    if (!Number.isNaN(t)) onCommit(t)
    setDraft(null)
  }
  return (
    <Input
      id={id}
      value={draft ?? formatStamp(value)}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      className="h-9 font-mono text-sm"
    />
  )
}

export default function AudioTrimTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const file = files.list[0]
  const state = useDecodedAudio(file)
  const player = useRef<HTMLAudioElement>(null)
  const stopAt = useRef<number | null>(null)

  const duration = state.pcm ? durationOf(state.pcm) : 0
  const [mode, setMode] = useState<'keep' | 'remove'>('keep')
  const [picked, setPicked] = useState<{ for?: File; range: [number, number] }>({ range: [0, 0] })
  // the handles belong to the staged file; a new one starts whole again
  const [start, end] = picked.for === file ? picked.range : [0, duration]
  const setRange = (range: [number, number]) => setPicked({ for: file, range })

  const length = end - start
  const result = mode === 'keep' ? length : duration - length
  const valid = duration > 0 && length >= 0.1 && result >= 0.1

  const playSelection = () => {
    const el = player.current
    if (!el) return
    el.currentTime = start
    stopAt.current = end
    const stop = () => {
      if (stopAt.current !== null && el.currentTime >= stopAt.current) {
        el.pause()
        stopAt.current = null
        el.removeEventListener('timeupdate', stop)
      }
    }
    el.addEventListener('timeupdate', stop)
    void el.play()
  }

  useStaleReset(job, [start, end, mode, output.choice])

  const run = () =>
    job.run((progress, signal) =>
      trimAudio(file, { start, end, mode }, output.choice, progress, signal),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel={mode === 'keep' ? 'TRIM' : 'CUT OUT'}
      onRun={run}
      canRun={valid}
      intakeHint="One file: MP3, WAV, M4A, OGG or FLAC."
      footnote={
        duration
          ? `Result: ${formatStamp(Math.max(0, result))} of ${formatStamp(duration)}`
          : undefined
      }
      workbench={
        <AudioPreview
          file={file}
          state={state}
          audioRef={player}
          wave={{
            height: 140,
            selection: duration ? [start, end] : undefined,
            onSelectionChange: setRange,
            shadeInside: mode === 'remove',
          }}
        >
          {duration > 0 && (
            <div className="mt-3 flex flex-col gap-2">
              <p className="font-sans text-[12.5px] leading-relaxed text-soft">
                {mode === 'keep' ? 'Keeping' : 'Removing'}{' '}
                <span className="text-foreground">{formatStamp(length)}</span>, from{' '}
                {formatStamp(start)} to {formatStamp(end)}.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={playSelection}
                className="self-start tracking-[0.1em]"
              >
                PLAY SELECTION
              </Button>
            </div>
          )}
        </AudioPreview>
      }
      settings={
        <>
          <Field label="Selection">
            <Segmented
              label="What to do with the selection"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'keep', label: 'Keep it' },
                { value: 'remove', label: 'Cut it out' },
              ]}
            />
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              {mode === 'keep'
                ? 'Everything outside the handles goes'
                : 'The part between the handles goes; the rest closes up'}
            </p>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start" htmlFor="trim-start">
              <TimeInput
                id="trim-start"
                value={start}
                disabled={!duration}
                onCommit={(t) => setRange([Math.max(0, Math.min(t, end - 0.1)), end])}
              />
            </Field>
            <Field label="End" htmlFor="trim-end">
              <TimeInput
                id="trim-end"
                value={end}
                disabled={!duration}
                onCommit={(t) => setRange([start, Math.min(duration, Math.max(t, start + 0.1))])}
              />
            </Field>
          </div>
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Drag the handles on the waveform, or type a time such as 1:05.3. Arrow keys nudge a
            focused handle by a tenth of a second, Shift by a whole one.
          </p>
          <OutputFields output={output} />
        </>
      }
    />
  )
}
