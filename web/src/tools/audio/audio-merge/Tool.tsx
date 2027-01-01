import { useEffect, useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { decodeAudio } from '@/ops/audio/decode'
import { FORMATS } from '@/ops/audio/encode'
import { mergeAudio, resolveFormat } from '@/ops/audio/ops'
import { durationOf, formatStamp } from '@/ops/audio/types'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

/** Lengths of every staged file; the decodes are cached, so the run reuses them. */
function useLengths(list: File[]) {
  const [lengths, setLengths] = useState(new Map<File, number>())
  useEffect(() => {
    let cancelled = false
    for (const file of list) {
      decodeAudio(file)
        .then((pcm) => {
          if (!cancelled) setLengths((prev) => new Map(prev).set(file, durationOf(pcm)))
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [list])
  return list.map((f) => lengths.get(f))
}

export default function AudioMergeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)
  const [crossfade, setCrossfade] = useState(0)
  const [name, setName] = useState('joined')

  const lengths = useLengths(files.list)
  const known = lengths.every((l) => l !== undefined)
  const total =
    lengths.reduce<number>((n, l) => n + (l ?? 0), 0) -
    crossfade * Math.max(0, files.list.length - 1)
  const ext = files.list[0]
    ? FORMATS[resolveFormat(files.list[0].name, output.format)].extension
    : 'mp3'

  useStaleReset(job, [crossfade, name, output.choice])

  const run = () =>
    job.run((progress, signal) =>
      mergeAudio(files.list, { crossfade, name }, output.choice, progress, signal),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      sortable
      cancellable
      compareSizes={false}
      runLabel="JOIN"
      onRun={run}
      canRun={files.list.length >= 2}
      intakeHint="Drag the numbers to set the order. Files play top to bottom."
      footnote={
        files.list.length < 2
          ? 'Add at least two files'
          : `${files.list.length} files · about ${known ? formatStamp(Math.max(0, total)) : '…'} in total`
      }
      workbench={<AudioPreview file={file} state={state} files={files.list} onPick={setPick} />}
      settings={
        <>
          <Field label="Crossfade" aside={crossfade ? `${crossfade.toFixed(1)} s` : 'none'}>
            <Slider
              min={0}
              max={5}
              step={0.5}
              value={[crossfade]}
              onValueChange={([v]) => setCrossfade(v)}
              aria-label="Crossfade length"
            />
            <p className="font-sans text-[12.5px] leading-relaxed text-faint">
              {crossfade
                ? 'Each file blends into the next; the total gets shorter by this much per join'
                : 'Straight joins, one file after the other'}
            </p>
          </Field>
          <Field label="Output name" htmlFor="merge-audio-name" aside={`.${ext}`}>
            <Input
              id="merge-audio-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 text-sm"
            />
          </Field>
          <OutputFields output={output} />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            &ldquo;Same&rdquo; uses the format of the first file. Files at different sample rates,
            or mono beside stereo, are matched to the highest of each before joining.
          </p>
        </>
      }
    />
  )
}
