import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ChartView } from '@/components/tool/ChartView'
import { ColumnPicker } from '@/components/tool/ColumnPicker'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { MAX_SERIES, type ChartKind, type ChartOptions } from '@/ops/data/chart/data'
import { drawChart, type Theme } from '@/ops/data/chart/draw'
import { rasterizeSvg } from '@/ops/image/formats/svg'
import { baseName } from '@/ops/names'
import { meta } from './meta'

const KINDS: { value: ChartKind; label: string }[] = [
  { value: 'bar', label: 'Bar' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'scatter', label: 'Dots' },
  { value: 'pie', label: 'Pie' },
]

export default function CsvChartTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const file = input.sources[0]
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [kind, setKind] = useState<ChartKind>('bar')
  /** left open, the columns are chosen to suit the file and the kind of chart */
  const [x, setX] = useState<string>()
  const [y, setY] = useState<string[]>()
  const [combine, setCombine] = useState<ChartOptions['combine']>('sum')
  const [title, setTitle] = useState('')
  const [theme, setTheme] = useState<Theme>('light')
  const [format, setFormat] = useState<'png' | 'svg'>('png')
  const [view, setView] = useState<'chart' | 'numbers'>('chart')

  // columns picked for one table mean nothing in the next
  const key = `${files.files[0]?.id ?? input.pasted.split('\n', 1)[0]}|${hasHeader}|${choice}`
  const [lastKey, setLastKey] = useState(key)
  if (key !== lastKey) {
    setLastKey(key)
    setX(undefined)
    setY(undefined)
  }

  const delimiter = choice === 'auto' ? undefined : choice
  const wanted = useMemo(
    () => file && { file, delimiter, hasHeader, options: { kind, x, y, combine } },
    [file, delimiter, hasHeader, kind, x, y, combine],
  )
  const preview = useJobPreview('chartData', wanted)
  const made = preview.value
  const data = made?.data
  const columns = made?.columns ?? []
  const numbers = columns.filter((column) => column.kind === 'number').map(({ name }) => name)
  const counting = combine === 'count' && kind !== 'scatter'
  useStaleReset(job, [input.pasted, wanted?.options, choice, hasHeader, title, theme, format])

  const pickKind = (next: ChartKind) => {
    setKind(next)
    // dots stand on numbers and the others on names, so the choice starts afresh
    if ((next === 'scatter') !== (kind === 'scatter')) setX(undefined)
  }

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, 'Drawing')
      const { svg } = drawChart(data!, { title: title.trim(), theme })
      const drawn = new File([svg], `${baseName(file.name)}-chart.svg`, { type: 'image/svg+xml' })
      const source = { sourceName: file.name, sourceSize: file.size }
      if (format === 'svg') return [{ file: drawn, ...source, note: 'Sharp at any size' }]
      // twice the size, so it stays sharp on a slide
      const size = { mode: 'scale', scale: 2 } as const
      return [{ ...(await rasterizeSvg(drawn, { format: 'image/png', size })), ...source }]
    })

  const measured = data && !counting ? data.y : []

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      needsFiles={false}
      canRun={Boolean(data) && !preview.busy && !preview.error}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows below."
      runLabel="SAVE CHART"
      onRun={run}
      footnote="Read and worked out in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error ?? made?.problem}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the chart shows here."
          notes={data?.notes}
        >
          {data && (
            <>
              <Segmented
                label="Show"
                value={view}
                onChange={setView}
                options={[
                  { value: 'chart', label: 'Chart' },
                  { value: 'numbers', label: 'Numbers' },
                ]}
                className="mt-3.5 max-w-sm"
              />
              {view === 'chart' ? (
                <ChartView data={data} title={title.trim()} theme={theme} />
              ) : (
                <TablePreview
                  names={[data.xName, ...data.series.map(({ name }) => name)]}
                  rows={data.labels
                    .slice(0, 200)
                    .map((label, i) => [
                      label,
                      ...data.series.map(({ values }) =>
                        values[i] === null ? '' : String(values[i]),
                      ),
                    ])}
                  total={data.labels.length}
                  limit={200}
                  label="The numbers drawn"
                  caption={
                    data.labels.length > 200 ? (
                      <p className="mt-2 readout text-[10px] text-faint normal-case">
                        First 200 of {data.labels.length.toLocaleString('en')} shown
                      </p>
                    ) : (
                      <></>
                    )
                  }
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
            placeholder={'month,sales\nJan,120\nFeb,180\nMar,150'}
          />
          <Field label="Kind">
            <Segmented label="Kind" value={kind} onChange={pickKind} options={KINDS} />
          </Field>
          {columns.length > 0 && (
            <>
              <Field
                label={kind === 'pie' ? 'A slice for each' : 'Along the bottom'}
                htmlFor="ch-x"
              >
                <SelectBox
                  id="ch-x"
                  value={x ?? data?.x ?? columns[0].name}
                  onChange={setX}
                  options={(kind === 'scatter' && numbers.length
                    ? numbers
                    : columns.map(({ name }) => name)
                  ).map((name) => ({ value: name, label: name }))}
                />
              </Field>
              {kind !== 'scatter' && (
                <Field label="Rows with the same name">
                  <Segmented
                    label="Rows with the same name"
                    value={combine}
                    onChange={setCombine}
                    options={[
                      { value: 'sum', label: 'Add up' },
                      { value: 'average', label: 'Average' },
                      { value: 'count', label: 'Count' },
                    ]}
                  />
                </Field>
              )}
              {!counting &&
                (kind === 'pie' ? (
                  <Field label="Size of each slice" htmlFor="ch-y">
                    <SelectBox
                      id="ch-y"
                      value={(y ?? measured)[0] ?? ''}
                      onChange={(name) => setY([name])}
                      options={numbers.map((name) => ({ value: name, label: name }))}
                    />
                  </Field>
                ) : (
                  <ColumnPicker
                    label="What to measure"
                    columns={numbers}
                    picked={y ?? measured}
                    onChange={setY}
                    none={`up to ${MAX_SERIES[kind]}`}
                  />
                ))}
            </>
          )}
          <Field label="Title" htmlFor="ch-title">
            <Input
              id="ch-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="None"
              className="h-10 text-sm"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Background">
              <Segmented
                label="Background"
                value={theme}
                onChange={setTheme}
                options={[
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </Field>
            <Field label="Save as">
              <Segmented
                label="Save as"
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'png', label: 'PNG' },
                  { value: 'svg', label: 'SVG' },
                ]}
              />
            </Field>
          </div>
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="ch-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
        </>
      }
    />
  )
}
