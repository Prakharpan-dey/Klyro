import { useMemo, useState } from 'react'
import { ColumnPicker } from '@/components/tool/ColumnPicker'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function CsvCompareTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const { sources } = input
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  /** undefined until something is picked: the key is guessed */
  const [keys, setKeys] = useState<string[]>()
  const [loose, setLoose] = useState(false)
  const [showSame, setShowSame] = useState(false)

  // a key picked for two files may not exist in the next two
  const pair = files.files
    .map((f) => f.id)
    .sort()
    .join('|')
  const [lastPair, setLastPair] = useState(pair)
  if (pair !== lastPair) {
    setLastPair(pair)
    setKeys(undefined)
  }

  const delimiter = choice === 'auto' ? undefined : choice
  const wanted = useMemo(
    () =>
      sources.length === 2
        ? { files: sources, delimiter, options: { keys, loose, showSame } }
        : undefined,
    [sources, delimiter, keys, loose, showSame],
  )
  const preview = useJobPreview('comparePreview', wanted)
  const made = wanted && preview.value
  useStaleReset(job, [choice, keys ?? null, loose, showSame])

  const problem =
    sources.length > 2 ? 'Comparing works on two files. Remove the others' : preview.error

  const run = () =>
    job.run((progress, signal) => {
      progress(0, 1, 'Comparing')
      return runData('compareTables', wanted!, signal)
    })

  const counts = made?.counts
  const tally = counts && [
    ['added', counts.added],
    ['removed', counts.removed],
    ['changed', counts.changed],
    ['the same', counts.same],
  ]
  const alike = counts && !counts.added && !counts.removed && !counts.changed

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      sortable
      canRun={Boolean(made) && !preview.busy && !problem}
      intakeHint="Two files: the older one first. Drag to swap them."
      runLabel="SAVE DIFFERENCES"
      onRun={run}
      footnote="Read and worked out in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={problem}
          busy={preview.busy}
          empty="Add two files, and what changed between them shows here."
          notes={made?.notes}
        >
          {made && tally ? (
            <>
              <dl className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {tally.map(([label, count]) => (
                  <div key={label} className="border border-line-soft px-3 py-2">
                    <dd className="font-sans text-[20px] leading-tight text-foreground">
                      {count.toLocaleString('en')}
                    </dd>
                    <dt className="font-sans text-[12px] text-dim">{label}</dt>
                  </div>
                ))}
              </dl>
              {alike && (
                <p className="mt-3.5 font-sans text-[12.5px] text-local">
                  No row was added, removed or changed.
                </p>
              )}
              {made.rows.length > 0 && (
                <TablePreview
                  names={made.names}
                  rows={made.rows}
                  total={made.total}
                  limit={100}
                  wrap
                  label="The differences"
                />
              )}
            </>
          ) : (
            <p className="mt-3.5 font-sans text-[12.5px] text-faint">
              Add the other file to compare it with.
            </p>
          )}
        </DataPreview>
      }
      settings={
        <>
          <ColumnPicker
            label="Match rows by"
            columns={made?.names.slice(1) ?? []}
            picked={keys ?? made?.keys ?? []}
            onChange={setKeys}
            none="whole rows"
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Pick what makes a row unique, such as an ID. With nothing picked, a changed row counts
            as one removed and one added.
          </p>
          <SwitchRow
            id="co-loose"
            label="Ignore capitals and extra spaces"
            checked={loose}
            onChange={setLoose}
          />
          <SwitchRow
            id="co-same"
            label="List unchanged rows too"
            checked={showSame}
            onChange={setShowSame}
          />
          <DelimiterField value={choice} onChange={setChoice} />
        </>
      }
    />
  )
}
