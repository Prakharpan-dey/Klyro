import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/components/tool/useStaleReset'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useFileJob } from '@/lib/useFileJob'
import {
  answerText,
  exportFormData,
  FILE_COLUMN,
  type FormDataParams,
  type FormTable,
} from '@/ops/pdf/formData'
import { meta } from './meta'

/** rows drawn on screen; the saved file always has them all */
const PREVIEW_ROWS = 50

function TablePreview({ table }: { table: FormTable }) {
  const hidden = table.rows.reduce((n, row) => n + row.hidden, 0)
  const cell = 'max-w-[260px] border border-line-soft px-2.5 py-1.5 text-left align-top'
  return (
    <Panel
      label="C · Answers"
      tone="deep"
      meta={
        <span className="text-dim">
          {table.rows.length} row{table.rows.length === 1 ? '' : 's'} · {table.columns.length} field
          {table.columns.length === 1 ? '' : 's'}
        </span>
      }
    >
      <div
        role="region"
        aria-label="Answers found"
        tabIndex={0}
        className="mt-3.5 max-h-[420px] overflow-auto border border-line-soft bg-well"
      >
        <table className="w-max border-collapse font-sans text-[12px] text-foreground">
          <thead className="sticky top-0 bg-panel text-soft">
            <tr>
              {[FILE_COLUMN, ...table.columns].map((name, i) => (
                <th key={i} scope="col" className={`${cell} font-medium break-words`}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(0, PREVIEW_ROWS).map((row, i) => (
              <tr key={i}>
                <th scope="row" className={`${cell} font-medium break-words`}>
                  {row.file}
                </th>
                {table.columns.map((name) => (
                  <td key={name} className={`${cell} break-words whitespace-pre-wrap`}>
                    {answerText(row.answers.get(name)).replace(/\r\n?/g, '\n')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.rows.length > PREVIEW_ROWS && (
        <p className="mt-2 font-sans text-[12px] text-faint">
          The first {PREVIEW_ROWS} rows are shown. The saved file has all {table.rows.length}.
        </p>
      )}
      {hidden > 0 && (
        <p className="mt-2 font-sans text-[12px] text-egress">
          {hidden} password field{hidden === 1 ? ' was' : 's were'} filled in. What was typed there
          is not shown or saved.
        </p>
      )}
    </Panel>
  )
}

export default function FormDataTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [format, setFormat] = useState<FormDataParams['format']>('csv')
  const [delimiter, setDelimiter] = useState<',' | ';'>(',')
  const [found, setFound] = useState<{ key: string; table: FormTable }>()
  useStaleReset(job, [format, delimiter])
  // a table belongs to the files it was read from
  const key = files.files.map((f) => f.id).join('|')
  const table = found?.key === key ? found.table : undefined

  const run = () =>
    job.run(async (progress) => {
      const result = await exportFormData(files.list, { format, delimiter }, progress)
      setFound({ key, table: result.table })
      return [result.output]
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={table && <TablePreview table={table} />}
      runLabel="READ ANSWERS"
      onRun={run}
      intakeHint="Several forms become one table"
      footnote="Reading happens here; nothing is sent anywhere"
      settings={
        <>
          <Field label="Save as">
            <Segmented
              label="Save as"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'csv', label: 'CSV' },
                { value: 'json', label: 'JSON' },
              ]}
            />
          </Field>
          {format === 'csv' && (
            <Field label="Between columns">
              <Segmented
                label="Between columns"
                value={delimiter}
                onChange={setDelimiter}
                options={[
                  { value: ',', label: 'Comma' },
                  { value: ';', label: 'Semicolon' },
                ]}
              />
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                Excel expects semicolons where the comma is the decimal mark, as in much of Europe.
                An answer a spreadsheet could run as a formula gets an apostrophe in front.
              </p>
            </Field>
          )}
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            One row per file, one column per field. Answers typed into password fields are left out.
          </p>
        </>
      }
    />
  )
}
