import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { SelectBox } from '@/components/tool/SelectBox'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import type { SplitOptions } from '@/ops/data/table/split'
import { baseName } from '@/ops/names'
import { meta } from './meta'

/** Parts listed in the preview; the rest are counted. */
const SHOWN = 100

export default function CsvSplitTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const { sources } = input
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [kind, setKind] = useState<SplitOptions['kind']>('rows')
  const [rows, setRows] = useState('1000')
  const [parts, setParts] = useState('2')
  const [column, setColumn] = useState('')

  const delimiter = choice === 'auto' ? undefined : choice
  const file = sources[0]
  const [columns, setColumns] = useState<string[]>([])
  const picked = columns.includes(column) ? column : (columns[0] ?? '')

  const options: SplitOptions = useMemo(() => {
    if (kind === 'value' && picked) return { kind, column: picked }
    // until the columns are known there is nothing to split by
    if (kind === 'value') return { kind: 'parts', count: 1 }
    // an empty box is no number, and says so
    return { kind, count: Number((kind === 'rows' ? rows : parts) || NaN) }
  }, [kind, picked, rows, parts])

  const wanted = useMemo(
    () => file && { file, delimiter, hasHeader, options },
    [file, delimiter, hasHeader, options],
  )
  const preview = useJobPreview('splitPreview', wanted)
  const made = preview.value
  if (made && made.columns !== columns) setColumns(made.columns)
  useStaleReset(job, [input.pasted, choice, hasHeader, options])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('splitTable', { file: each, delimiter, hasHeader, options }, signal)
        },
        signal,
      ),
    )

  const base = file ? baseName(file.name) : ''

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      needsFiles={false}
      canRun={(sources.length > 1 || (Boolean(made) && !preview.busy)) && !preview.error}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="SPLIT IT"
      onRun={run}
      footnote="Your original files are not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the parts show here."
          notes={made?.notes}
        >
          {made && (
            <>
              <p className="mt-3.5 font-sans text-[12.5px] text-local">
                {made.total.toLocaleString('en')} rows into {made.parts.length.toLocaleString('en')}{' '}
                {made.parts.length === 1 ? 'file' : 'files'}
              </p>
              <ul
                aria-label="The files it makes"
                tabIndex={0}
                className="mt-2 max-h-72 divide-y divide-line-soft overflow-y-auto border border-line-soft font-sans text-[12.5px] outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {made.parts.slice(0, SHOWN).map((part, i) => (
                  <li key={i} className="flex justify-between gap-3 px-2.5 py-1.5">
                    <span className="truncate text-foreground">
                      {base}-{part.label}
                    </span>
                    <span className="shrink-0 text-dim">
                      {part.rows.toLocaleString('en')} {part.rows === 1 ? 'row' : 'rows'}
                    </span>
                  </li>
                ))}
              </ul>
              {made.parts.length > SHOWN && (
                <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                  First {SHOWN} of {made.parts.length} shown
                </p>
              )}
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'city,name\nPune,Asha\nGoa,José\nPune,Ben'}
          />
          <Field label="Split by">
            <Segmented
              label="Split by"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'rows', label: 'Rows' },
                { value: 'parts', label: 'Parts' },
                { value: 'value', label: 'Column' },
              ]}
            />
          </Field>
          {kind === 'rows' && (
            <Field label="Rows in each file" htmlFor="cs-rows">
              <Input
                id="cs-rows"
                type="number"
                min={1}
                value={rows}
                onChange={(e) => setRows(e.target.value)}
                className="h-10 text-sm"
              />
            </Field>
          )}
          {kind === 'parts' && (
            <Field label="Number of files" htmlFor="cs-parts">
              <Input
                id="cs-parts"
                type="number"
                min={1}
                value={parts}
                onChange={(e) => setParts(e.target.value)}
                className="h-10 text-sm"
              />
            </Field>
          )}
          {kind === 'value' && columns.length > 0 && (
            <Field label="A file for each value of" htmlFor="cs-column">
              <SelectBox
                id="cs-column"
                value={picked}
                onChange={setColumn}
                options={columns.map((name) => ({ value: name, label: name }))}
              />
            </Field>
          )}
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cs-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
        </>
      }
    />
  )
}
