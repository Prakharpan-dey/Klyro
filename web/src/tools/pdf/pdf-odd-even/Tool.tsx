import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { plural } from '@/lib/format'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGoodLists } from '@/ops/batch'
import { splitOddEven, type OddEven } from '@/ops/pdf/pages/pageExtras'
import { meta } from './meta'

export default function OddEvenTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [keep, setKeep] = useState<OddEven>('both')

  useStaleReset(job, [keep])
  const known = files.files.length > 0 && files.files.every((f) => f.meta?.pages)
  const pages = files.files.reduce((n, f) => n + (f.meta?.pages ?? 0), 0)
  const odd = files.files.reduce((n, f) => n + Math.ceil((f.meta?.pages ?? 0) / 2), 0)
  const noEven = keep === 'even' && known && pages === odd && files.files.length > 0
  const nothing = noEven && files.files.every((f) => f.meta?.pages === 1)

  const counts = [keep !== 'even' && `${odd} odd`, keep !== 'odd' && `${pages - odd} even`].filter(
    Boolean,
  )

  const run = () =>
    job.run(async (progress) => {
      const settled = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        settled.push(...(await Promise.allSettled([splitOddEven(file, keep)])))
      }
      progress(files.list.length, files.list.length, 'Done')
      return keepGoodLists(files.list, settled)
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="SAVE PAGES"
      onRun={run}
      canRun={!nothing}
      footnote={
        known && !nothing ? `${plural(pages, 'page')} in · ${counts.join(' · ')}` : undefined
      }
      settings={
        <Field label="Keep">
          <Segmented
            label="Pages to keep"
            value={keep}
            onChange={setKeep}
            options={[
              { value: 'both', label: 'Both' },
              { value: 'odd', label: 'Odd' },
              { value: 'even', label: 'Even' },
            ]}
          />
          {nothing ? (
            <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
              A one-page PDF has no even pages
            </p>
          ) : (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {keep === 'both'
                ? 'Two files for each PDF: pages 1, 3, 5 and pages 2, 4, 6.'
                : keep === 'odd'
                  ? 'One file for each PDF, with pages 1, 3, 5 and so on.'
                  : 'One file for each PDF, with pages 2, 4, 6 and so on.'}{' '}
              Pages are counted from the start of the file, whatever number is printed on them.
              Bookmarks are not carried over.
            </p>
          )}
        </Field>
      }
    />
  )
}
