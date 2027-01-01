import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { CsvStyleFields } from '@/components/tool/CsvStyleFields'
import { DataPreview } from '@/components/tool/DataPreview'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useCsvStyle } from '@/hooks/useCsvStyle'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { cn } from '@/lib/utils'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function ExcelToCsvTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.xlsx')
  const csv = useCsvStyle()
  const { style } = csv
  const [which, setWhich] = useState<'all' | 'shown'>('all')
  const [picked, setPicked] = useState<{ file: File; sheet: number }>()

  const { sources } = input
  const file = sources[0]
  const wanted = useMemo(() => file && { file }, [file])
  const preview = useJobPreview('excelPreview', wanted)
  const sheets = preview.value ?? []
  // a sheet picked in one workbook means nothing in the next
  const shown = picked && picked.file === file ? picked.sheet : 0
  const sheet = sheets[shown]
  const single = sources.length === 1 && sheets.length > 1
  const only = single && which === 'shown' ? shown : undefined
  useStaleReset(job, [style, only])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('excelToCsv', { file: each, sheet: only, style }, signal)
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
      canRun={sources.length > 1 || (sheets.length > 0 && !preview.busy && !preview.error)}
      intakeHint="An .xlsx workbook. Every sheet with cells becomes a file."
      runLabel="MAKE CSV"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a workbook, and its sheets show here."
          notes={sheet?.note ? [sheet.note] : []}
        >
          {sheet && (
            <>
              {sheets.length > 1 && (
                <div role="group" aria-label="Sheets" className="mt-3.5 flex flex-wrap gap-1.5">
                  {sheets.map((each, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={i === shown}
                      onClick={() => setPicked({ file, sheet: i })}
                      className={cn(
                        'tap max-w-56 truncate border px-2.5 py-1.5 font-sans text-[12px] outline-none focus-visible:ring-1 focus-visible:ring-ring',
                        i === shown
                          ? 'border-primary text-foreground'
                          : 'border-line-soft text-dim hover:text-foreground',
                      )}
                    >
                      {each.name}
                      {each.hidden && ' (hidden)'}
                    </button>
                  ))}
                </div>
              )}
              {sheet.rows.length ? (
                <TablePreview
                  names={sheet.rows[0]}
                  rows={sheet.rows.slice(1)}
                  total={sheet.total - 1}
                  label={`Sheet ${sheet.name}`}
                />
              ) : (
                <p className="mt-3.5 font-sans text-[12.5px] text-faint">This sheet is empty.</p>
              )}
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          {single && (
            <Field label="Sheets to save">
              <Segmented
                label="Sheets to save"
                value={which}
                onChange={setWhich}
                options={[
                  { value: 'all', label: `All ${sheets.length}` },
                  { value: 'shown', label: 'The one shown' },
                ]}
              />
            </Field>
          )}
          <CsvStyleFields csv={csv} />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Cells are written as the workbook stores them: 50% is 0.5, and a formula is its last
            result. Dates are written as 2026-12-22.
          </p>
        </>
      }
    />
  )
}
