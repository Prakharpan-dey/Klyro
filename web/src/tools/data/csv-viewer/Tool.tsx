import { useMemo, useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTableChange } from '@/hooks/useTableChange'
import { useNewTable } from '@/hooks/useNewTable'
import { useToolFiles } from '@/hooks/useToolFiles'
import { focusSoon } from '@/lib/focusSoon'
import type { Change } from '@/ops/data/table/change'
import {
  MISSING_COLUMN,
  needsValue,
  type Filter,
  type Test,
  type ViewOptions,
} from '@/ops/data/table/view'
import { meta } from './meta'

const PAGE = 100
const COLUMNS = 300

const TESTS: { value: Test; label: string }[] = [
  { value: 'contains', label: 'contains' },
  { value: 'lacks', label: 'does not contain' },
  { value: 'is', label: 'is' },
  { value: 'is-not', label: 'is not' },
  { value: 'starts', label: 'starts with' },
  { value: 'ends', label: 'ends with' },
  { value: 'more', label: 'is more than' },
  { value: 'less', label: 'is less than' },
  { value: 'empty', label: 'is empty' },
  { value: 'filled', label: 'is not empty' },
]

export default function CsvViewerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [options, setOptions] = useState<ViewOptions>({ search: '', filters: [] })
  const [from, setFrom] = useState(0)
  const [wrap, setWrap] = useState(false)

  useNewTable(files, input, hasHeader, choice, () => {
    setFrom(0)
    setOptions((all) => ({ search: all.search, filters: [] }))
  })
  const set = (some: Partial<ViewOptions>) => {
    setOptions((all) => ({ ...all, ...some }))
    setFrom(0)
  }
  const setFilter = (at: number, some: Partial<Filter>) =>
    set({ filters: options.filters.map((each, i) => (i === at ? { ...each, ...some } : each)) })

  const change: Change = useMemo(() => ({ kind: 'view', options }), [options])
  const page = useMemo(() => ({ from, count: PAGE }), [from])
  const { preview, made, run, canRun } = useTableChange({
    input,
    job,
    choice,
    hasHeader,
    change,
    page,
  })
  const columns = made?.columns ?? []
  // fewer rows than before, and the page being looked at is gone
  if (made && from > 0 && from >= made.total && !preview.busy) setFrom(0)

  // up, then down, then as in the file
  const sortBy = (column: string) => {
    const { sort } = options
    if (sort?.column !== column) set({ sort: { column, descending: false } })
    else set({ sort: sort.descending ? undefined : { column, descending: true } })
  }

  // rows pasted since may be narrower than the ones the choice was made for
  if (preview.error?.startsWith(MISSING_COLUMN) && (options.sort || options.filters.length)) {
    setOptions({ search: options.search, filters: [] })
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
      runLabel="SAVE THESE ROWS"
      onRun={run}
      footnote="Your original file is not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the table shows here."
          notes={made?.notes}
        >
          {made && (
            <>
              <div className="mt-3.5 flex flex-wrap items-center gap-3">
                <Input
                  type="search"
                  aria-label="Search every column"
                  placeholder="Search every column"
                  value={options.search}
                  onChange={(e) => set({ search: e.target.value })}
                  className="h-9 max-w-sm flex-1 text-sm"
                />
                <span role="status" className="readout text-[10px] text-local">
                  {made.summary}
                </span>
              </div>
              <TablePreview
                names={made.names}
                rows={made.rows}
                total={made.total}
                label="The table"
                limit={PAGE}
                columnLimit={COLUMNS}
                wrap={wrap}
                sort={options.sort}
                onSort={sortBy}
                caption={
                  <div className="mt-2 flex items-center justify-between gap-3 readout text-[10px] text-faint normal-case">
                    <span>
                      {made.total
                        ? `Rows ${(from + 1).toLocaleString('en')} to ${(from + made.rows.length).toLocaleString('en')} of ${made.total.toLocaleString('en')}`
                        : 'No rows match'}
                      {made.names.length > COLUMNS &&
                        ` · first ${COLUMNS} of ${made.names.length.toLocaleString('en')} columns`}
                    </span>
                    <span className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={from === 0}
                        onClick={() => setFrom(Math.max(0, from - PAGE))}
                      >
                        PREVIOUS
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={from + PAGE >= made.total}
                        onClick={() => setFrom(from + PAGE)}
                      >
                        NEXT
                      </Button>
                    </span>
                  </div>
                }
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
            placeholder={'name,city,amount\nAsha,Pune,120\nJosé,Goa,80'}
          />
          <Field label="Show only rows where">
            {options.filters.map((filter, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
                <SelectBox
                  label={`Filter ${i + 1}: column`}
                  value={filter.column}
                  onChange={(column) => setFilter(i, { column })}
                  options={columns.map((name) => ({ value: name, label: name }))}
                />
                <SelectBox
                  label={`Filter ${i + 1}: test`}
                  value={filter.test}
                  onChange={(test) => setFilter(i, { test })}
                  options={TESTS}
                />
                <Button
                  variant="outline"
                  aria-label={`Remove filter ${i + 1}`}
                  data-remove={i}
                  onClick={() => {
                    set({ filters: options.filters.filter((_, at) => at !== i) })
                    focusSoon(`[data-remove="${i}"]`, `[data-remove="${i - 1}"]`, '[data-add]')
                  }}
                  className="h-9 px-2.5"
                >
                  <XIcon />
                </Button>
                {needsValue(filter.test) && (
                  <Input
                    aria-label={`Filter ${i + 1}: value`}
                    placeholder="this"
                    value={filter.value}
                    onChange={(e) => setFilter(i, { value: e.target.value })}
                    className="col-span-2 h-9 text-sm"
                  />
                )}
              </div>
            ))}
            <Button
              variant="outline"
              data-add
              disabled={!columns.length}
              onClick={() =>
                set({
                  filters: [
                    ...options.filters,
                    { column: columns[0], test: 'contains', value: '' },
                  ],
                })
              }
              className="h-9 self-start"
            >
              <PlusIcon data-icon="inline-start" />
              ADD A FILTER
            </Button>
          </Field>
          <SwitchRow
            id="cv-wrap"
            label="Show long cells in full"
            checked={wrap}
            onChange={setWrap}
          />
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cv-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Click a column name to sort by it, again to turn the order round, and once more to undo.
          </p>
        </>
      }
    />
  )
}
