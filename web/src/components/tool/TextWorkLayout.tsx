import { useMemo, type ReactNode } from 'react'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { usePreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { formatBytes } from '@/lib/format'
import { eachFile } from '@/ops/batch'
import type { FileJobInput, MadeStart, MadeTable } from '@/ops/textJobs'
import type { OutputFile } from '@/ops/types'
import type { ToolMeta } from '@/tools/types'
import { DataPreview } from './DataPreview'
import { JsonMistake } from './JsonMistake'
import { PasteField } from './PasteField'
import { TablePreview } from './TablePreview'
import { TextPreview } from './TextPreview'
import { ToolLayout } from './ToolLayout'

/** Where the work is done: a preview of the first file, and the whole of each. */
export interface TextRunner {
  start: (input: FileJobInput, signal: AbortSignal) => Promise<MadeStart>
  save: (input: FileJobInput, signal: AbortSignal) => Promise<OutputFile[]>
}

export interface TextWorkProps<N extends string, O> {
  meta: ToolMeta
  job: N
  /** left out while the settings are not complete */
  options: O | undefined
  /** settings above and below the box to paste into */
  before?: ReactNode
  after?: ReactNode
  /** what is wrong with the settings themselves */
  problem?: string
  pasteLabel?: string
  placeholder: string
  /** given, a paste that carries a web page's own formatting comes in as HTML */
  pasteHtml?: boolean
  /** the text is sentences, whose lines wrap on the screen */
  prose?: boolean
  /** what pasted text is called; its ending can decide how it is read */
  pastedName: string
  intakeHint: string
  empty: string
  runLabel: string
  footnote?: string
  /** shows the table that came with the result in its own way */
  table?: (table: MadeTable) => ReactNode
}

/**
 * Text in, text out: files or pasted text, a preview that keeps up with the
 * settings, and a result to copy or save. The layouts for each section's own
 * jobs are built on this.
 */
export function TextWorkLayout<N extends string, O>({
  meta,
  job: name,
  options,
  before,
  after,
  problem,
  pasteLabel = 'Or paste it',
  placeholder,
  pasteHtml,
  prose,
  pastedName,
  intakeHint,
  empty,
  runLabel,
  footnote = 'Read and written in this tab',
  table,
  runner,
}: TextWorkProps<N, O> & {
  /** must keep its identity between renders */
  runner: TextRunner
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
  const preview = usePreview<FileJobInput, MadeStart>(runner.start, wanted)
  const made = wanted && preview.value
  const wrong = file ? (problem ?? preview.error) : undefined

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runner.save({ job: name, file: each, options }, signal)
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
          {made?.table &&
            (table?.(made.table) ?? (
              <TablePreview
                label={made.table.label}
                names={made.table.names}
                rows={made.table.rows}
                total={made.table.total}
              />
            ))}
          {made &&
            (made.file ? (
              <p className="mt-3.5 font-sans text-[12.5px] text-soft">
                This is not text but a file: {made.file.name}, {formatBytes(made.file.size)}. Save
                it to open it.
              </p>
            ) : (
              <TextPreview
                text={made.text}
                partial={made.partial}
                label="the result"
                wrap={prose}
              />
            ))}
        </DataPreview>
      }
      settings={
        <>
          {before}
          <PasteField
            input={input}
            label={pasteLabel}
            placeholder={placeholder}
            html={pasteHtml}
            prose={prose}
          />
          {after}
        </>
      }
    />
  )
}
