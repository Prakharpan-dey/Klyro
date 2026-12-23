import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteBox } from '@/components/tool/PasteField'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import type { JsonCompareOptions } from '@/ops/data/json/compare'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonCompareTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [before, setBefore] = useState('')
  const [after, setAfter] = useState('')
  const [lists, setLists] = useState<JsonCompareOptions['lists']>('match')
  const staged = files.list

  // typing stays smooth while the comparison catches up
  const first = useDeferredValue(before)
  const second = useDeferredValue(after)
  const sources = useMemo(() => {
    if (staged.length) return staged
    return [
      ['Before', first],
      ['After', second],
    ].flatMap(([name, text]) => (text.trim() ? [new File([text], name)] : []))
  }, [staged, first, second])

  const wanted = useMemo(
    () => (sources.length === 2 ? { files: sources, options: { lists } } : undefined),
    [sources, lists],
  )
  const preview = useJobPreview('compareJsonPreview', wanted)
  const made = wanted && preview.value
  useStaleReset(job, [before, after, lists])

  const problem =
    sources.length > 2 ? 'Comparing works on two files. Remove the others' : preview.error

  const run = () =>
    job.run((progress, signal) => {
      progress(0, 1, 'Comparing')
      return runData('compareJson', wanted!, signal)
    })

  const tally =
    made &&
    ([
      ['added', made.counts.added],
      ['removed', made.counts.removed],
      ['changed', made.counts.changed],
    ] as const)

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      sortable
      compareSizes={false}
      needsFiles={false}
      canRun={Boolean(made?.total) && !preview.busy && !problem}
      intakeHint="Two files: the older one first. Or paste both instead."
      runLabel="SAVE DIFFERENCES"
      onRun={run}
      footnote="Read and compared in this tab"
      workbench={
        <DataPreview
          input={{ sources }}
          problem={problem}
          busy={preview.busy}
          notes={made?.notes}
          empty="Add two files, or paste two pieces of JSON, and what changed shows here."
        >
          {made && tally ? (
            <>
              <dl className="mt-3.5 grid grid-cols-3 gap-3">
                {tally.map(([label, count]) => (
                  <div key={label} className="border border-line-soft px-3 py-2">
                    <dd className="font-sans text-[20px] leading-tight text-foreground">
                      {count.toLocaleString('en')}
                    </dd>
                    <dt className="font-sans text-[12px] text-dim">{label}</dt>
                  </div>
                ))}
              </dl>
              {made.total ? (
                <TablePreview
                  names={['Change', 'Where', 'Before', 'After']}
                  rows={made.rows}
                  total={made.total}
                  limit={100}
                  label="The differences"
                />
              ) : (
                <p className="mt-3.5 font-sans text-[12.5px] text-local">
                  Both hold the same values.
                </p>
              )}
            </>
          ) : (
            <p className="mt-3.5 font-sans text-[12.5px] text-faint">
              Add the other one to compare it with.
            </p>
          )}
        </DataPreview>
      }
      settings={
        <>
          {!staged.length && (
            <>
              <PasteBox
                id="paste-before"
                label="Or paste the older JSON"
                value={before}
                onChange={setBefore}
                placeholder={'{"port": 80, "hosts": ["a", "b"]}'}
              />
              <PasteBox
                id="paste-after"
                label="And the newer"
                value={after}
                onChange={setAfter}
                placeholder={'{"hosts": ["b", "a"], "port": 443}'}
              />
            </>
          )}
          <Field label="Items in a list">
            <Segmented
              label="Items in a list"
              value={lists}
              onChange={setLists}
              options={[
                { value: 'match', label: 'Any order' },
                { value: 'order', label: 'Order counts' },
              ]}
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {lists === 'match'
              ? 'Items are matched by their id, key or name where they have one, and otherwise by being equal.'
              : 'An item that moved counts as removed in one place and added in another.'}{' '}
            The order of keys never matters, and 1.0 is the same as 1.
          </p>
        </>
      }
    />
  )
}
