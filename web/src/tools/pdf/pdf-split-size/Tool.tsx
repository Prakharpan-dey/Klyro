import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatBytes, plural } from '@/lib/format'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGoodLists } from '@/ops/batch'
import { MB, splitBySize } from '@/ops/pdf/pages/splitSize'
import { meta } from './meta'

/** Below this the bookkeeping in a PDF outweighs its pages. */
const LEAST_MB = 0.05

export default function SplitSizeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [megabytes, setMegabytes] = useState('5')

  useStaleReset(job, [megabytes])
  const value = Number(megabytes)
  const valid = Number.isFinite(value) && value >= LEAST_MB
  const limit = Math.floor(value * MB)
  const over = files.list.filter((f) => f.size > limit)
  // a file that will not open has no page count; its size says nothing useful
  const readable = files.files.every((f) => f.meta?.pages)
  const allFit = valid && readable && files.list.length > 0 && !over.length

  const run = () =>
    job.run(async (progress, signal) => {
      const settled = []
      const single = files.list.length === 1
      for (const [i, file] of files.list.entries()) {
        const task = splitBySize(file, {
          limit,
          signal,
          onProgress: (done, total, label) =>
            single
              ? progress(done, total, label)
              : progress(i + done / total, files.list.length, `${file.name} · ${label}`),
        })
        settled.push(...(await Promise.allSettled([task])))
        signal.throwIfAborted()
      }
      return keepGoodLists(files.list, settled)
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      cancellable
      runLabel="SPLIT"
      onRun={run}
      canRun={valid && !allFit}
      footnote={
        valid && over.length
          ? over.length === 1
            ? `${formatBytes(over[0].size)} in · parts of ${value} MB or less out`
            : `${plural(over.length, 'file')} over ${value} MB`
          : undefined
      }
      settings={
        <Field label="Largest part" htmlFor="size-limit" aside="MB">
          <Input
            id="size-limit"
            type="number"
            min={LEAST_MB}
            step="any"
            value={megabytes}
            onChange={(e) => setMegabytes(e.target.value)}
            aria-invalid={!valid}
            className="h-10 text-base"
          />
          {!valid && (
            <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
              Enter {LEAST_MB} MB or more
            </p>
          )}
          {allFit && (
            <p className="font-sans text-[12.5px] leading-relaxed text-egress">
              {files.list.length === 1
                ? `This PDF is ${formatBytes(files.list[0].size)}, already within the limit`
                : 'These PDFs are all within the limit already'}
            </p>
          )}
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            A megabyte here is 1,048,576 bytes. Email adds about a third to an attachment on the
            way, so for a 25 MB mailbox choose 18. Links to pages in another part are removed, and
            bookmarks are not carried over.
          </p>
        </Field>
      }
    />
  )
}
