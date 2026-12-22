import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/components/tool/useStaleReset'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { plural } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { keepGood } from '@/ops/batch'
import { joinIntoOnePage, planSinglePage, type SinglePageParams } from '@/ops/pdf/pageExtras'
import { MM_PER_PT } from '@/ops/pdf/stamp'
import { meta } from './meta'
import { usePageSizes } from '@/components/tool/usePageSizes'

const mm = (points: number) => Math.round(points * MM_PER_PT).toLocaleString('en-GB')

export default function SinglePageTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const sizes = usePageSizes(files.list)
  const [gapMm, setGapMm] = useState(0)
  const [widths, setWidths] = useState<SinglePageParams['widths']>('fit')

  useStaleReset(job, [gapMm, widths])
  const known = files.list.flatMap((file) => sizes.get(file) ?? [])
  const mixed = files.list.some((file) => {
    const pages = sizes.get(file)
    return pages?.some((p) => Math.abs(p.width - pages[0].width) > 0.5)
  })

  let outcome: string | undefined
  if (files.list.length === 1 && known.length) {
    const { sheets, scale } = planSinglePage(known, { gapMm, widths })
    outcome =
      sheets.length > 1
        ? `${plural(known.length, 'page')} in · too long for one page, so ${sheets.length} long pages out`
        : `${plural(known.length, 'page')} in · one page of ${mm(sheets[0].width)} × ${mm(sheets[0].height)} mm out` +
          (scale < 0.9995 ? ` · scaled to ${Math.floor(scale * 100)}% to fit` : '')
  }

  const run = () =>
    job.run(async (progress) => {
      const settled = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        settled.push(...(await Promise.allSettled([joinIntoOnePage(file, { gapMm, widths })])))
      }
      progress(files.list.length, files.list.length, 'Done')
      return keepGood(files.list, settled)
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="JOIN PAGES"
      onRun={run}
      footnote={outcome}
      settings={
        <>
          <Field label="Gap between pages" aside={`${gapMm} mm`}>
            <Slider
              aria-label="Gap between pages in millimetres"
              min={0}
              max={50}
              step={1}
              value={[gapMm]}
              onValueChange={([v]) => setGapMm(v)}
            />
          </Field>

          <Field label="Pages of different widths">
            <Segmented
              label="Pages of different widths"
              value={widths}
              onChange={setWidths}
              options={[
                { value: 'fit', label: 'Fit' },
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {widths === 'fit'
                ? 'Narrower pages are enlarged to the width of the widest one.'
                : `Pages keep their own size and line up ${widths === 'center' ? 'in the middle' : `on the ${widths}`}.`}
              {known.length > 0 && !mixed && ' All pages here have the same width.'}
            </p>
          </Field>
        </>
      }
    />
  )
}
