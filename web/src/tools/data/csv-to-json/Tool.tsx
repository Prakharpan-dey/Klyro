import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { TablePreview } from '@/components/tool/TablePreview'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { csvToJson, type CsvToJsonOptions } from '@/ops/data/convert/csvJson'
import { runData } from '@/ops/data/run'
import { nameColumns } from '@/ops/data/table/header'
import { readTable } from '@/ops/data/table/read'
import { meta } from './meta'

export default function CsvToJsonTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [delimiter, setDelimiter] = useState<DelimiterChoice>('auto')
  const [shape, setShape] = useState<CsvToJsonOptions['shape']>('objects')
  const [hasHeader, setHasHeader] = useState(true)
  const [typed, setTyped] = useState(true)
  const [compact, setCompact] = useState(false)
  const [view, setView] = useState<'json' | 'table'>('json')

  const options: CsvToJsonOptions = { shape, hasHeader, typed, indent: compact ? 0 : 2 }
  const chosen = delimiter === 'auto' ? undefined : delimiter
  useStaleReset(job, [input.pasted, delimiter, options])

  const { head } = input
  const table = useMemo(() => {
    if (!head) return undefined
    const read = readTable(head.text, chosen)
    // the part that was read most likely stops in the middle of a row
    if (head.partial && read.rows.length > 1) read.rows.pop()
    return read
  }, [head, chosen])

  const named = useMemo(() => table && nameColumns(table, hasHeader), [table, hasHeader])
  const json = table && csvToJson(table, options).parts.join('')

  const problem = input.error ?? (table && !table.rows.length && 'There is nothing in this file')

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (file, i) => {
          progress(i, input.sources.length, file.name)
          return runData('csvToJson', { file, delimiter: chosen, options }, signal)
        },
        signal,
      ),
    )

  const switches = [
    ['The first row holds the names', hasHeader, setHasHeader, 'cj-head'] as const,
    ['Write numbers and true/false as such', typed, setTyped, 'cj-typed'] as const,
    ...(shape === 'lines' ? [] : [['Leave out spaces', compact, setCompact, 'cj-min'] as const]),
  ]

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      needsFiles={false}
      canRun={Boolean(table?.rows.length)}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows below."
      runLabel="MAKE JSON"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <Panel
          label="C · Preview"
          tone="deep"
          meta={
            input.sources.length > 1 && (
              <span className="text-dim normal-case">{input.sources[0].name}</span>
            )
          }
        >
          {problem ? (
            <p role="alert" className="mt-3.5 font-sans text-[12.5px] text-destructive">
              {problem}
            </p>
          ) : named && json !== undefined ? (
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
                <TextPreview text={json} partial={Boolean(head?.partial)} label="the JSON" />
              ) : (
                <TablePreview
                  names={named.names}
                  rows={named.rows}
                  partial={Boolean(head?.partial)}
                  label="Rows as read"
                />
              )}
              {!head?.partial && named.notes.length > 0 && (
                <p role="status" className="mt-2 font-sans text-[12px] text-egress">
                  {named.notes.join(' ')}
                </p>
              )}
            </>
          ) : (
            <p className="mt-3.5 font-sans text-[12.5px] text-faint">
              Add a file or paste some rows, and the JSON shows here.
            </p>
          )}
        </Panel>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'id,name,city\n007,Asha,Pune\n008,José,Goa'}
          />
          <DelimiterField value={delimiter} onChange={setDelimiter} found={table?.delimiter} />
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
          {switches.map(([label, value, onChange, id]) => (
            <div key={id} className="flex items-center justify-between gap-3">
              <Label htmlFor={id} className="font-sans text-[13px] text-soft">
                {label}
              </Label>
              <Switch id={id} checked={value} onCheckedChange={onChange} />
            </div>
          ))}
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
