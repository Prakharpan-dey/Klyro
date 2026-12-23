import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useTableHead } from '@/hooks/useTableHead'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { nameColumns } from '@/ops/data/table/header'
import { baseName } from '@/ops/names'
import { meta } from './meta'

export default function CsvToExcelTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [into, setInto] = useState<'one' | 'each'>('one')
  const { table, partial, problem, delimiter, notes } = useTableHead(input, choice)
  useStaleReset(job, [input.pasted, choice, hasHeader, into])

  const { sources } = input
  const named = useMemo(() => table && nameColumns(table, hasHeader), [table, hasHeader])

  const run = () =>
    job.run((progress, signal) => {
      const make = (some: File[], name: string) =>
        runData('csvToExcel', { files: some, delimiter, hasHeader, name }, signal)
      if (into === 'one' && sources.length > 1) {
        progress(0, 1, `${sources.length} files`)
        return make(sources, 'workbook')
      }
      return eachFile(
        sources,
        (file, i) => {
          progress(i, sources.length, file.name)
          return make([file], baseName(file.name))
        },
        signal,
      )
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      sortable
      compareSizes={false}
      needsFiles={false}
      canRun={sources.length > 1 || Boolean(table)}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="MAKE WORKBOOK"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={problem}
          empty="Add a file or paste some rows, and they show here."
          notes={[...notes, ...(partial ? [] : (named?.notes ?? []))]}
        >
          {named && (
            <TablePreview
              names={named.names}
              rows={named.rows}
              total={partial ? undefined : named.rows.length}
              label="Rows as read"
            />
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'id,name,total\n007,Asha,1.50\n008,José,2.00'}
          />
          <DelimiterField value={choice} onChange={setChoice} found={table?.delimiter} />
          {sources.length > 1 && (
            <Field label="Several files">
              <Segmented
                label="Several files"
                value={into}
                onChange={setInto}
                options={[
                  { value: 'one', label: 'One workbook' },
                  { value: 'each', label: 'One each' },
                ]}
              />
            </Field>
          )}
          <SwitchRow
            id="cx-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            A column becomes numbers only when all of it is. Leading zeros and numbers of more than
            15 digits stay text, because Excel would change them.
          </p>
        </>
      }
    />
  )
}
