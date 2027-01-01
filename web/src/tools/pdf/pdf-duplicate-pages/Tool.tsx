import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { plural } from '@/lib/format'
import { parsePageList } from '@/lib/pageRange'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGood } from '@/ops/batch'
import {
  duplicateOrder,
  duplicatePages,
  MAX_DUPLICATED,
  type DuplicateParams,
} from '@/ops/pdf/pages/pageExtras'
import { meta } from './meta'

const SHOWN = 10

export default function DuplicatePagesTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [which, setWhich] = useState<'all' | 'some'>('all')
  const [list, setList] = useState('1')
  const [copies, setCopies] = useState('2')
  const [order, setOrder] = useState<DuplicateParams['order']>('each')

  useStaleReset(job, [which, list, copies, order])
  const total = Number(copies)
  const copiesError =
    !Number.isInteger(total) || total < 2 ? 'Enter a whole number, 2 or more' : undefined

  // checked against every file whose length is known, so a page that only some
  // of them have is caught before anything runs
  let listError: string | undefined
  let tooMany: string | undefined
  let before = 0
  let after = 0
  for (const { file, meta: info } of files.files) {
    if (!info?.pages) continue
    const parsed = which === 'some' ? parsePageList(list, info.pages) : undefined
    if (parsed?.error) {
      listError ??= files.files.length > 1 ? `${file.name}: ${parsed.error}` : parsed.error
      continue
    }
    if (copiesError) continue
    const count = info.pages + (parsed?.pages.length ?? info.pages) * (total - 1)
    if (count > MAX_DUPLICATED) {
      tooMany ??= `${file.name} would have ${count.toLocaleString('en-GB')} pages. The most is ${MAX_DUPLICATED.toLocaleString('en-GB')}.`
    }
    before += info.pages
    after += count
  }
  const valid = !copiesError && !listError && !tooMany

  const first = files.files[0]?.meta?.pages
  let example = ''
  if (valid && first) {
    const pages = which === 'some' ? parsePageList(list, first).pages : undefined
    const sequence = duplicateOrder(first, { pages, copies: total, order })
    example = sequence
      .slice(0, SHOWN)
      .map((p) => p + 1)
      .join(' ')
    if (sequence.length > SHOWN) example += ' …'
  }

  const run = () =>
    job.run(async (progress) => {
      const settled = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        const task = async () => {
          const count = files.files[i].meta?.pages ?? 0
          const parsed = which === 'some' ? parsePageList(list, count) : undefined
          // a file that would not open has no page count, and says so itself
          if (parsed?.error && count) throw new Error(parsed.error)
          return duplicatePages(file, { pages: parsed?.pages, copies: total, order })
        }
        settled.push(...(await Promise.allSettled([task()])))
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
      runLabel="DUPLICATE"
      onRun={run}
      // a page list means nothing until each file's length is known
      canRun={valid && files.files.every((f) => f.meta)}
      footnote={
        valid && after ? (
          <>
            {plural(before, 'page')} in · {plural(after, 'page')} out
            {example && (
              <span className="block normal-case">
                {files.files.length > 1 ? 'First file: ' : 'New order: '}
                {example}
              </span>
            )}
          </>
        ) : undefined
      }
      settings={
        <>
          <Field label="Pages">
            <Segmented
              label="Pages to repeat"
              value={which}
              onChange={setWhich}
              options={[
                { value: 'all', label: 'All' },
                { value: 'some', label: 'Chosen' },
              ]}
            />
            {which === 'some' && (
              <Input
                id="dup-pages"
                aria-label="Page numbers to repeat"
                value={list}
                onChange={(e) => setList(e.target.value)}
                placeholder="2, 5-7"
                aria-invalid={Boolean(listError)}
                className="h-10 text-sm"
              />
            )}
            {listError && (
              <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
                {listError}
              </p>
            )}
          </Field>

          <Field label="Copies in total" htmlFor="dup-copies" aside="original included">
            <Input
              id="dup-copies"
              type="number"
              min={2}
              step={1}
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
              aria-invalid={Boolean(copiesError ?? tooMany)}
              className="h-10 text-base"
            />
            {(copiesError ?? tooMany) && (
              <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
                {copiesError ?? tooMany}
              </p>
            )}
          </Field>

          <Field label="Order">
            <Segmented
              label="Where the copies go"
              value={order}
              onChange={setOrder}
              options={[
                { value: 'each', label: '1 1 2 2' },
                { value: 'set', label: '1 2 1 2' },
              ]}
            />
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              {order === 'each'
                ? 'Each copy goes right after its own page.'
                : which === 'some'
                  ? 'The chosen pages repeat as a set, right after the last one chosen.'
                  : 'The whole document repeats from start to end.'}{' '}
              A form field on a copied page keeps its name, so an answer typed on one copy shows on
              all of them.
            </p>
          </Field>
        </>
      }
    />
  )
}
