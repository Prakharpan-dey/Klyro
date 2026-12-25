import { useState } from 'react'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { reverseAudio } from '@/ops/audio/ops'
import { AudioPreview } from '../_shared/AudioPreview'
import { OutputFields } from '../_shared/OutputFields'
import { useOutputChoice } from '../_shared/useOutputChoice'
import { useDecodedAudio } from '../_shared/useDecodedAudio'
import { meta } from './meta'

export default function AudioReverseTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const output = useOutputChoice()
  const [pick, setPick] = useState(0)
  const file = files.list[Math.min(pick, files.list.length - 1)]
  const state = useDecodedAudio(file)

  useStaleReset(job, [output.choice])

  const run = () =>
    job.run((progress, signal) => reverseAudio(files.list, output.choice, progress, signal))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="REVERSE"
      onRun={run}
      intakeHint="One file or several; each is flipped on its own."
      workbench={<AudioPreview file={file} state={state} files={files.list} onPick={setPick} />}
      settings={
        <>
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Every file comes back playing from its last moment to its first, at the same length and
            sample rate. Nothing else changes.
          </p>
          <OutputFields output={output} />
        </>
      }
    />
  )
}
