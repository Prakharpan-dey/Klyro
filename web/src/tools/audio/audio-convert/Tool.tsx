import { useState } from 'react'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { convertAudio } from '@/ops/audio/ops'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

export default function AudioConvertTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice('mp3')
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)

  useStaleReset(job, [output.choice])

  const run = () =>
    job.run((progress, signal) => convertAudio(files.list, output.choice, progress, signal))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes
      runLabel="CONVERT"
      onRun={run}
      canRun={output.format !== 'same'}
      intakeHint="MP3, WAV, M4A, OGG, FLAC or WebM sound. Drop as many as you like."
      footnote={`${files.list.length || 'No'} file${files.list.length === 1 ? '' : 's'} · all to the same format`}
      workbench={<AudioPreview file={file} state={state} files={files.list} onPick={setPick} />}
      settings={<OutputFields output={output} allowSame={false} />}
    />
  )
}
