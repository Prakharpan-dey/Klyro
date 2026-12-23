import { useMemo, type ReactNode } from 'react'
import { useDataInput } from '@/hooks/useDataInput'
import { useDevPreview } from '@/hooks/useDevPreview'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { formatBytes } from '@/lib/format'
import { eachFile } from '@/ops/batch'
import type { DevOptions, DevTextJob } from '@/ops/dev/jobs'
import { runDev } from '@/ops/dev/run'
import type { ToolMeta } from '@/tools/types'
import { DataPreview } from './DataPreview'
import { JsonMistake } from './JsonMistake'
import { PasteField } from './PasteField'
import { TextPreview } from './TextPreview'
import { ToolLayout } from './ToolLayout'

/**
 * Text in, text out: files or pasted text, a preview that keeps up with the
 * settings, and a result to copy or save. The work itself is one of the text
 * jobs in ops/dev/jobs.ts.
 */
export function TextToolLayout<N extends DevTextJob>({
  meta,
  job: name,
  options,
  before,
  after,
  problem,
  pasteLabel = 'Or paste it',
  placeholder,
  pastedName,
  intakeHint,
  empty,
  runLabel,
  footnote = 'Read and written in this tab',
}: {
  meta: ToolMeta
  job: N
  /** left out while the settings are not complete */
  options: DevOptions<N> | undefined
  /** settings above and below the box to paste into */
  before?: ReactNode
  after?: ReactNode
  /** what is wrong with the settings themselves */
  problem?: string
  pasteLabel?: string
  placeholder: string
  /** what pasted text is called; its ending can decide how it is read */
  pastedName: string
  intakeHint: string
  empty: string
  runLabel: string
  footnote?: string
}) {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, pastedName)
  const file = input.sources[0]
  const settings = JSON.stringify(options)

  useStaleReset(job, [input.pasted, settings])
  const wanted = useMemo(
    () =>
      file && settings !== undefined
        ? { job: name, file, options: JSON.parse(settings) as unknown }
        : undefined,
    [name, file, settings],
  )
  const preview = useDevPreview('start', wanted)
  const made = wanted && preview.value
  const wrong = file ? (problem ?? preview.error) : undefined

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runDev('save', { job: name, file: each, options }, signal)
        },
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
      needsFiles={false}
      canRun={
        options !== undefined &&
        (input.sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error))
      }
      intakeHint={intakeHint}
      runLabel={runLabel}
      onRun={run}
      footnote={footnote}
      workbench={
        <DataPreview
          input={input}
          problem={wrong}
          help={wrong && input.head && <JsonMistake text={input.head.text} message={wrong} />}
          busy={preview.busy}
          empty={empty}
          notes={made?.notes ?? []}
        >
          {made &&
            (made.file ? (
              <p className="mt-3.5 font-sans text-[12.5px] text-soft">
                This is not text but a file: {made.file.name}, {formatBytes(made.file.size)}. Save
                it to open it.
              </p>
            ) : (
              <TextPreview text={made.text} partial={made.partial} label="the result" />
            ))}
        </DataPreview>
      }
      settings={
        <>
          {before}
          <PasteField input={input} label={pasteLabel} placeholder={placeholder} />
          {after}
        </>
      }
    />
  )
}
