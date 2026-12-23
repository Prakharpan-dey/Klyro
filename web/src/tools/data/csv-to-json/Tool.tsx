import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useTableHead } from '@/hooks/useTableHead'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { csvToJson, type CsvToJsonOptions } from '@/ops/data/convert/csvJson'
import { runData } from '@/ops/data/run'
import { nameColumns } from '@/ops/data/table/header'
import { meta } from './meta'

const START_ONLY =
  'Only the start of the file was read for this. A column of numbers here is written as text if anything further down is not a number.'

export default function CsvToJsonTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [shape, setShape] = useState<CsvToJsonOptions['shape']>('objects')
  const [hasHeader, setHasHeader] = useState(true)
  const [typed, setTyped] = useState(true)
  const [compact, setCompact] = useState(false)
  const [view, setView] = useState<'json' | 'table'>('json')

  const options: CsvToJsonOptions = { shape, hasHeader, typed, indent: compact ? 0 : 2 }
  const { table, partial, problem, delimiter, notes } = useTableHead(input, choice)
  useStaleReset(job, [input.pasted, choice, options])

  const named = useMemo(() => table && nameColumns(table, hasHeader), [table, hasHeader])
  const json = table && csvToJson(table, options).parts.join('')

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (file, i) => {
          progress(i, input.sources.length, file.name)
          return runData('csvToJson', { file, delimiter, options }, signal)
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
      canRun={input.sources.length > 1 || Boolean(table)}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="MAKE JSON"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={problem}
          empty="Add a file or paste some rows, and the JSON shows here."
          notes={[...notes, ...(partial ? (typed ? [START_ONLY] : []) : (named?.notes ?? []))]}
        >
          {named && json !== undefined && (
            <>
              <Segmented
                label="Show"
                value={view}
                onChange={setView}
                options={[
                  { value: 'json', label: 'JSON' },
                  { value: 'table', label: 'Rows as read' },
                ]}
                className="mt-3.5 max-w-sm"
              />
              {view === 'json' ? (
                <TextPreview text={json} partial={partial} label="the JSON" />
              ) : (
                <TablePreview
                  names={named.names}
                  rows={named.rows}
                  total={partial ? undefined : named.rows.length}
                  label="Rows as read"
                />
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
            placeholder={'id,name,city\n007,Asha,Pune\n008,José,Goa'}
          />
          <DelimiterField value={choice} onChange={setChoice} found={table?.delimiter} />
          <Field label="Write each row as">
            <Segmented
              label="Write each row as"
              value={shape}
              onChange={setShape}
              options={[
                { value: 'objects', label: 'Object' },
                { value: 'arrays', label: 'Array' },
                { value: 'lines', label: 'JSON Lines' },
              ]}
            />
          </Field>
          <SwitchRow
            id="cj-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <SwitchRow
            id="cj-typed"
            label="Write numbers and true/false as such"
            checked={typed}
            onChange={setTyped}
          />
          {shape !== 'lines' && (
            <SwitchRow
              id="cj-min"
              label="Leave out spaces"
              checked={compact}
              onChange={setCompact}
            />
          )}
          {typed && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              A column counts as numbers only when all of it does. Leading zeros and numbers of more
              than 15 digits stay text, because other programs would change them.
            </p>
          )}
        </>
      }
    />
  )
}
