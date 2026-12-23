import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { CsvStyleFields } from '@/components/tool/CsvStyleFields'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteField } from '@/components/tool/PasteField'
import { TablePreview } from '@/components/tool/TablePreview'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useCsvStyle } from '@/hooks/useCsvStyle'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import type { ListStyle } from '@/ops/data/convert/jsonTable'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonToCsvTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.json')
  const csv = useCsvStyle()
  const { style } = csv
  const [lists, setLists] = useState<ListStyle>('cell')
  const [view, setView] = useState<'table' | 'csv'>('table')
  useStaleReset(job, [input.pasted, lists, style])

  const file = input.sources[0]
  const wanted = useMemo(() => file && { file, lists, style }, [file, lists, style])
  const preview = useJobPreview('jsonPreview', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('jsonToCsv', { file: each, lists, style }, signal)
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
      // with several files, one that is broken is skipped and named
      canRun={input.sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error)}
      intakeHint="A .json or .jsonl file. Or paste the JSON instead."
      runLabel="MAKE CSV"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some JSON, and the table shows here."
          notes={made?.notes}
        >
          {made && (
            <>
              <Segmented
                label="Show"
                value={view}
                onChange={setView}
                options={[
                  { value: 'table', label: 'Table' },
                  { value: 'csv', label: 'CSV' },
                ]}
                className="mt-3.5 max-w-sm"
              />
              {view === 'table' ? (
                <TablePreview
                  names={made.names}
                  rows={made.rows}
                  total={made.total}
                  label="The table"
                />
              ) : (
                <TextPreview text={made.text} partial={made.partial} label="the CSV" />
              )}
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste JSON"
            placeholder={'[\n  {"id": 7, "name": "Asha", "address": {"city": "Pune"}}\n]'}
          />
          <Field label="Lists inside a record">
            <Segmented
              label="Lists inside a record"
              value={lists}
              onChange={setLists}
              options={[
                { value: 'cell', label: 'One cell' },
                { value: 'columns', label: 'Own columns' },
              ]}
            />
          </Field>
          <CsvStyleFields csv={csv} />
        </>
      }
    />
  )
}
