import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteField } from '@/components/tool/PasteField'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import type { Dialect, SqlOptions } from '@/ops/data/convert/sql'
import { runData } from '@/ops/data/run'
import { meta } from './meta'
import { baseName } from '@/ops/names'

/** "Sales 2026.csv" → "sales_2026": plain names save quoting them in every query. */
function tableName(file: File | undefined): string {
  const name = baseName(file?.name ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
  return !name || name === 'pasted' ? 'my_table' : name
}

export default function DataToSqlTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted')
  const [dialect, setDialect] = useState<Dialect>('postgres')
  const [named, setNamed] = useState('')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [create, setCreate] = useState(true)
  const [emptyIsNull, setEmptyIsNull] = useState(true)
  const file = input.sources[0]
  const several = input.sources.length > 1

  const delimiter = choice === 'auto' ? undefined : choice
  // with several files each needs a table of its own
  const own = several ? '' : named.trim()
  useStaleReset(job, [input.pasted, dialect, own, choice, hasHeader, create, emptyIsNull])

  const settings = useMemo(
    () => ({ delimiter, hasHeader, options: { dialect, create, emptyIsNull } }),
    [delimiter, hasHeader, dialect, create, emptyIsNull],
  )
  const inputFor = (each: File) => {
    const options: SqlOptions = { ...settings.options, table: own || tableName(each) }
    return { ...settings, file: each, options }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- inputFor is made of these
  const wanted = useMemo(() => file && inputFor(file), [file, own, settings])
  const preview = useTextPreview('tableToSql', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('tableToSql', inputFor(each), signal)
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
      canRun={input.sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error)}
      intakeHint="A .csv, .tsv, .json or .jsonl file. Or paste rows instead."
      runLabel="MAKE SQL"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and the SQL shows here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && <TextPreview text={made.text} partial={made.partial} label="the SQL" />}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows or JSON"
            placeholder={'id,name,joined\n007,Asha,2026-01-05\n008,José,2026-02-11'}
          />
          <Field label="Database">
            <Segmented
              label="Database"
              value={dialect}
              onChange={setDialect}
              options={[
                { value: 'postgres', label: 'PostgreSQL' },
                { value: 'mysql', label: 'MySQL' },
                { value: 'sqlite', label: 'SQLite' },
              ]}
            />
          </Field>
          {several ? (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Each file becomes a table named after it.
            </p>
          ) : (
            <Field label="Table name" htmlFor="sql-table">
              <Input
                id="sql-table"
                value={named}
                onChange={(e) => setNamed(e.target.value)}
                placeholder={tableName(file)}
                className="h-10 text-sm"
              />
            </Field>
          )}
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="sql-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <SwitchRow
            id="sql-create"
            label="Create the table too"
            checked={create}
            onChange={setCreate}
          />
          <SwitchRow
            id="sql-null"
            label="Write empty cells as NULL"
            checked={emptyIsNull}
            onChange={setEmptyIsNull}
          />
        </>
      }
    />
  )
}
