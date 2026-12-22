import { useMemo } from 'react'
import type { DelimiterChoice } from '@/components/tool/DelimiterField'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import type { Change } from '@/ops/data/table/change'
import type { useDataInput } from './useDataInput'
import type { useFileJob } from './useFileJob'
import { useJobPreview } from './useJobPreview'
import { useStaleReset } from './useStaleReset'

/**
 * Everything a tool that changes a whole table has in common: a preview of the
 * first file, and saving all of them. `change` must keep its identity while it
 * is the same; undefined holds the preview back.
 */
export function useTableChange({
  input,
  job,
  choice,
  hasHeader,
  change,
  page,
}: {
  input: ReturnType<typeof useDataInput>
  job: ReturnType<typeof useFileJob>
  choice: DelimiterChoice
  hasHeader: boolean
  change: Change
  /** which rows to show, when not the first few */
  page?: { from: number; count: number }
}) {
  const { sources } = input
  const file = sources[0]
  const delimiter = choice === 'auto' ? undefined : choice
  const from = page?.from
  const count = page?.count

  const wanted = useMemo(
    () => file && { file, delimiter, hasHeader, change, from, count },
    [file, delimiter, hasHeader, change, from, count],
  )
  const preview = useJobPreview('changePreview', wanted)
  useStaleReset(job, [input.pasted, choice, hasHeader, change])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('changeTable', { file: each, delimiter, hasHeader, change }, signal)
        },
        signal,
      ),
    )

  const ready = Boolean(preview.value) && !preview.busy && !preview.error
  return { preview, made: preview.value, run, canRun: sources.length > 1 || ready }
}
