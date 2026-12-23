import { useMemo, useState } from 'react'
import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { SelectBox } from '@/components/tool/SelectBox'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { focusSoon } from '@/lib/focusSoon'
import { SAMPLE_KINDS, type SampleColumn, type SampleKind } from '@/ops/data/convert/sample'
import type { SampleFormat } from '@/ops/data/jobs'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

const MAX_ROWS = 200_000
/** Made for the preview; the first rows are the same however many follow. */
const PREVIEW_ROWS = 20

const nameOf = (kind: SampleKind) => SAMPLE_KINDS.find((each) => each.value === kind)!.name

const START: SampleColumn[] = (['number', 'name', 'email', 'city', 'date', 'amount'] as const).map(
  (kind) => ({ kind, name: nameOf(kind) }),
)

export default function SampleDataTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [columns, setColumns] = useState(START)
  const [rows, setRows] = useState('100')
  const [seed, setSeed] = useState('klyro')
  const [format, setFormat] = useState<SampleFormat>('csv')

  const count = Number(rows)
  const names = columns.map(({ name }) => name.trim())
  const tidy = useMemo(
    () => columns.map((each) => ({ ...each, name: each.name.trim() })),
    [columns],
  )
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  const problem = !columns.length
    ? 'Add a column first'
    : names.includes('')
      ? 'Every column needs a name'
      : twice !== undefined
        ? `Two columns are called "${twice}"`
        : !Number.isInteger(count) || count < 1 || count > MAX_ROWS
          ? `Rows must be a whole number from 1 to ${MAX_ROWS.toLocaleString('en')}`
          : undefined

  const wanted = useMemo(
    () =>
      problem
        ? undefined
        : { options: { columns: tidy, rows: Math.min(count, PREVIEW_ROWS), seed }, format },
    [problem, tidy, count, seed, format],
  )
  const preview = useTextPreview('sampleData', wanted)
  const made = wanted && preview.value
  useStaleReset(job, [columns, rows, seed, format])

  const change = (at: number, some: Partial<SampleColumn>) =>
    setColumns(columns.map((each, i) => (i === at ? { ...each, ...some } : each)))

  /** A new kind brings its own name, unless the name was typed in. */
  const changeKind = (at: number, kind: SampleKind) => {
    const { name, kind: before } = columns[at]
    change(at, name === nameOf(before) ? { kind, name: nameOf(kind) } : { kind })
  }

  const add = () => {
    const { value, name } =
      SAMPLE_KINDS.find((each) => !columns.some(({ kind }) => kind === each.value)) ??
      SAMPLE_KINDS[0]
    let own = name
    for (let n = 2; names.includes(own); n++) own = `${name}_${n}`
    setColumns([...columns, { kind: value, name: own }])
  }

  const run = () =>
    job.run((progress, signal) => {
      progress(0, 1, `${count.toLocaleString('en')} rows`)
      return runData(
        'sampleData',
        { options: { columns: tidy, rows: count, seed }, format },
        signal,
      )
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      canRun={!problem}
      runLabel="MAKE DATA"
      onRun={run}
      outputLabel="C · Output"
      footnote="Made up in this tab. None of it belongs to anyone"
      workbench={
        <DataPreview
          label="B · Preview"
          // there is no file, but something to preview all the same
          input={{ sources: PRETEND }}
          problem={problem ?? preview.error}
          busy={preview.busy}
          empty="The first rows show here."
        >
          {made && (
            <TextPreview
              text={made.text}
              partial={made.partial || count > PREVIEW_ROWS}
              label="the data"
            />
          )}
        </DataPreview>
      }
      settings={
        <>
          <Field label="Columns" aside={String(columns.length)}>
            <ol className="flex flex-col gap-1.5">
              {columns.map(({ name, kind }, i) => (
                <li key={i} className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
                  <SelectBox
                    label={`Column ${i + 1}: what it holds`}
                    value={kind}
                    onChange={(value) => changeKind(i, value)}
                    options={SAMPLE_KINDS}
                  />
                  <Input
                    aria-label={`Column ${i + 1}: name`}
                    value={name}
                    onChange={(e) => change(i, { name: e.target.value })}
                    className="h-9 text-sm"
                  />
                  <Button
                    variant="outline"
                    aria-label={`Remove column ${i + 1}: ${name}`}
                    onClick={() => {
                      setColumns(columns.filter((_, at) => at !== i))
                      focusSoon(`[data-remove="${i}"]`, `[data-remove="${i - 1}"]`, '[data-add]')
                    }}
                    data-remove={i}
                    className="h-9 px-2.5"
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ol>
            <Button variant="outline" onClick={add} data-add className="h-9 self-start">
              <PlusIcon data-icon="inline-start" />
              ADD A COLUMN
            </Button>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Rows" htmlFor="sd-rows">
              <Input
                id="sd-rows"
                type="number"
                min={1}
                max={MAX_ROWS}
                value={rows}
                onChange={(e) => setRows(e.target.value)}
                className="h-10 text-sm"
              />
            </Field>
            <Field label="Seed" htmlFor="sd-seed">
              <Input
                id="sd-seed"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className="h-10 text-sm"
              />
            </Field>
          </div>
          <Field label="Save as">
            <Segmented
              label="Save as"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'csv', label: 'CSV' },
                { value: 'json', label: 'JSON' },
                { value: 'lines', label: 'JSON Lines' },
              ]}
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The same seed and columns always give the same data. Change the seed for different rows.
          </p>
        </>
      }
    />
  )
}

const PRETEND = [new File([], 'sample')]
