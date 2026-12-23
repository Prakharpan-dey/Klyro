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
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTableChange } from '@/hooks/useTableChange'
import { useNewTable } from '@/hooks/useNewTable'
import { useToolFiles } from '@/hooks/useToolFiles'
import type { Change } from '@/ops/data/table/change'
import type { CleanOptions } from '@/ops/data/table/clean'
import { MISSING_COLUMN } from '@/ops/data/table/view'
import { meta } from './meta'

const START: CleanOptions = {
  columns: [],
  trim: true,
  squeeze: false,
  markers: false,
  letters: 'keep',
  dropRows: true,
  dropColumns: false,
  missing: 'keep',
  fill: '',
}

const SWITCHES = [
  ['trim', 'Trim spaces at the ends of cells'],
  ['squeeze', 'Turn double spaces into one'],
  ['markers', 'Count N/A, NaN, null, none, unknown, - and ? as empty'],
  ['dropRows', 'Drop empty rows'],
  ['dropColumns', 'Drop empty columns'],
] as const

export default function CsvCleanerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [options, setOptions] = useState(START)
  const set = (some: Partial<CleanOptions>) => setOptions((all) => ({ ...all, ...some }))

  useNewTable(files, input, hasHeader, choice, () => set({ columns: [] }))

  const change: Change = useMemo(() => ({ kind: 'clean', options }), [options])
  const { preview, made, run, canRun } = useTableChange({ input, job, choice, hasHeader, change })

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
      runLabel="CLEAN IT"
      onRun={run}
      footnote="Your original file is not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the cleaned table shows here."
          notes={made?.notes}
        >
          {made && (
            <>
              <p className="mt-3.5 font-sans text-[12.5px] text-local">{made.summary}</p>
              <TablePreview
                names={made.names}
                rows={made.rows}
                total={made.total}
                label="The cleaned table"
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
            placeholder={'name,city\n Asha ,Pune\n,\nJosé,N/A'}
          />
          {SWITCHES.map(([key, label]) => (
            <SwitchRow
              key={key}
              id={`cc-${key}`}
              label={label}
              checked={options[key]}
              onChange={(on) => set({ [key]: on })}
            />
          ))}
          <Field label="Capitals">
            <Segmented
              label="Capitals"
              value={options.letters}
              onChange={(letters) => set({ letters })}
              options={[
                { value: 'keep', label: 'Keep' },
                { value: 'lower', label: 'lower' },
                { value: 'upper', label: 'UPPER' },
                { value: 'title', label: 'Title' },
              ]}
              className="[&_button]:normal-case"
            />
          </Field>
          <Field label="Missing values">
            <Segmented
              label="Missing values"
              value={options.missing}
              onChange={(missing) => set({ missing })}
              options={[
                { value: 'keep', label: 'Keep' },
                { value: 'fill', label: 'Fill' },
                { value: 'above', label: 'Copy above' },
                { value: 'drop', label: 'Drop row' },
              ]}
            />
          </Field>
          {options.missing === 'fill' && (
            <Field label="Fill them with" htmlFor="cc-fill">
              <Input
                id="cc-fill"
                value={options.fill}
                onChange={(e) => set({ fill: e.target.value })}
                placeholder="0"
                className="h-10 text-sm"
              />
            </Field>
          )}
          <ColumnPicker
            label="Only in these columns"
            columns={made?.columns ?? []}
            picked={options.columns}
            onChange={(columns) => set({ columns })}
            none="all columns"
          />
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cc-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
        </>
      }
    />
  )
}
