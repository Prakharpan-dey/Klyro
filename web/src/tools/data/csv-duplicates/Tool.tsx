import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ColumnPicker } from '@/components/tool/ColumnPicker'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTableChange } from '@/hooks/useTableChange'
import { useNewTable } from '@/hooks/useNewTable'
import { useToolFiles } from '@/hooks/useToolFiles'
import type { Change } from '@/ops/data/table/change'
import type { DedupeOptions } from '@/ops/data/table/dedupe'
import { MISSING_COLUMN } from '@/ops/data/table/view'
import { meta } from './meta'

export default function CsvDuplicatesTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [options, setOptions] = useState<DedupeOptions>({
    columns: [],
    keep: 'first',
    loose: false,
    show: 'unique',
  })
  const set = (some: Partial<DedupeOptions>) => setOptions((all) => ({ ...all, ...some }))

  useNewTable(files, input, hasHeader, choice, () => set({ columns: [] }))

  const change: Change = useMemo(() => ({ kind: 'dedupe', options }), [options])
  const { preview, made, run, canRun } = useTableChange({ input, job, choice, hasHeader, change })
  const repeats = options.show === 'repeats'

  // rows pasted since may be narrower than the ones the choice was made for
  if (preview.error?.startsWith(MISSING_COLUMN) && options.columns.length) {
    set({ columns: [] })
  }

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      needsFiles={false}
      canRun={canRun}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="SAVE ROWS"
      onRun={run}
      footnote="Your original file is not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the result shows here."
          notes={made?.notes}
        >
          {made && (
            <>
              <p className="mt-3.5 font-sans text-[12.5px] text-local">{made.summary}</p>
              <TablePreview
                names={made.names}
                rows={made.rows}
                total={made.total}
                label="The rows left"
              />
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'name,email\nAsha,a@example.com\nAsha R,a@example.com'}
          />
          <ColumnPicker
            label="Rows are the same when these match"
            columns={made?.columns ?? []}
            picked={options.columns}
            onChange={(columns) => set({ columns })}
            none="every column"
          />
          <Field label="Save">
            <Segmented
              label="Save"
              value={options.show}
              onChange={(show) => set({ show })}
              options={[
                { value: 'unique', label: 'Without repeats' },
                { value: 'repeats', label: 'Only the repeats' },
              ]}
            />
          </Field>
          {!repeats && (
            <Field label="Of each set, keep">
              <Segmented
                label="Of each set, keep"
                value={options.keep}
                onChange={(keep) => set({ keep })}
                options={[
                  { value: 'first', label: 'The first' },
                  { value: 'last', label: 'The last' },
                ]}
              />
            </Field>
          )}
          <SwitchRow
            id="cu-loose"
            label="Ignore capitals and extra spaces"
            checked={options.loose}
            onChange={(loose) => set({ loose })}
          />
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cu-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
        </>
      }
    />
  )
}
