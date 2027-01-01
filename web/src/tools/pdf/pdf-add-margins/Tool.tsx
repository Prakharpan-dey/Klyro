import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { PagePreview } from '@/components/tool/PagePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGood } from '@/ops/batch'
import { addMargins, marginLayout, marginProblem, type MarginParams } from '@/ops/pdf/core/margins'
import { MM_PER_PT } from '@/ops/pdf/core/stamp'
import { usePageSizes } from '@/hooks/usePageSizes'
import { meta } from './meta'

const SIDES = ['top', 'right', 'bottom', 'left'] as const
type Entry = (typeof SIDES)[number] | 'binding'

const mm = (points: number) => Math.round(points * MM_PER_PT)
/** An empty box means none, not a mistake. */
const read = (text: string) => (text.trim() ? Number(text) : 0)

export default function AddMarginsTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const sizes = usePageSizes(files.list)
  const [mode, setMode] = useState<MarginParams['mode']>('grow')
  const [entries, setEntries] = useState<Record<Entry, string>>({
    top: '10',
    right: '10',
    bottom: '10',
    left: '10',
    binding: '0',
  })
  const [shown, setShown] = useState<{ file: File; page: number }>()

  useStaleReset(job, [mode, entries])
  const params: MarginParams = {
    mode,
    top: read(entries.top),
    right: read(entries.right),
    bottom: read(entries.bottom),
    left: read(entries.left),
    binding: read(entries.binding),
  }
  const names: Entry[] = [...SIDES, 'binding']
  const bad = (name: Entry) => !Number.isFinite(params[name]) || params[name] < 0

  let error: string | undefined
  if (names.some(bad)) error = 'Margins must be 0 mm or more'
  else if (names.every((name) => params[name] === 0)) error = 'Enter a margin for at least one side'
  else {
    for (const file of files.list) {
      const problem = sizes
        .get(file)
        ?.map((size, i) => marginProblem(size, params, i))
        .find(Boolean)
      if (!problem) continue
      error = files.list.length > 1 ? `${file.name}: ${problem}` : problem
      break
    }
  }
  const usable = !names.some(bad)

  // the first one that opens: a damaged file should not hide the others
  const first = files.list.find((f) => sizes.get(f))
  const page = shown && shown.file === first ? shown.page : 0
  const size = first && sizes.get(first)?.[page]
  const paper = size && usable ? marginLayout(size, params, page) : undefined

  const run = () =>
    job.run(async (progress) => {
      const settled = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        settled.push(...(await Promise.allSettled([addMargins(file, params)])))
      }
      progress(files.list.length, files.list.length, 'Done')
      return keepGood(files.list, settled)
    })

  const input = (name: Entry, label: string) => (
    <div key={name} className="flex flex-col gap-1.5">
      <label htmlFor={`margin-${name}`} className="readout text-dim">
        {label}
      </label>
      <Input
        id={`margin-${name}`}
        type="number"
        min={0}
        step="any"
        value={entries[name]}
        onChange={(e) => setEntries((all) => ({ ...all, [name]: e.target.value }))}
        aria-invalid={bad(name)}
        className="h-10 text-base"
      />
    </div>
  )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="ADD MARGINS"
      onRun={run}
      canRun={!error}
      footnote={
        size && paper && !error
          ? `Page ${page + 1} · ${mm(size.width)} × ${mm(size.height)} mm in · ${mm(paper.width)} × ${mm(paper.height)} mm out` +
            (mode === 'shrink' ? ` · content at ${Math.round(paper.page.w * 100)}%` : '')
          : undefined
      }
      workbench={
        first && sizes.get(first) ? (
          <PagePreview
            file={first}
            page={page}
            onPageChange={(next) => setShown({ file: first, page: next })}
            hint={files.list.length > 1 ? first.name : undefined}
            sheet={usable ? (seen, index) => marginLayout(seen, params, index) : undefined}
          />
        ) : undefined
      }
      settings={
        <>
          <Field label="Make room by">
            <Segmented
              label="How to make room"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'grow', label: 'Larger page' },
                { value: 'shrink', label: 'Smaller content' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {mode === 'grow'
                ? 'The page gets larger and its content keeps its size. Anything cropped away earlier stays hidden, but it is still in the file.'
                : 'The paper keeps its size. The content is scaled to fit and centred in the space left, so some sides may get more than you asked for.'}
            </p>
          </Field>

          <Field label="Space to add" aside="mm">
            <div className="grid grid-cols-2 gap-3">
              {SIDES.map((side) => input(side, side[0].toUpperCase() + side.slice(1)))}
            </div>
          </Field>

          <Field label="Binding" aside="mm">
            {input('binding', 'Extra on the inside edge')}
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Added on the left of odd pages and the right of even ones, for printing on both sides.
            </p>
          </Field>

          {error && (
            <p className="font-sans text-[12.5px] leading-relaxed text-destructive">{error}</p>
          )}
        </>
      }
    />
  )
}
