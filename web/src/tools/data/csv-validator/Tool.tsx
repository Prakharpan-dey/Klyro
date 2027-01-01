import { useMemo, useState } from 'react'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { cn } from '@/lib/utils'
import { meta } from './meta'

export default function CsvValidatorTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const { sources } = input
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)

  const delimiter = choice === 'auto' ? undefined : choice
  const file = sources[0]
  const wanted = useMemo(() => file && { file, delimiter, hasHeader }, [file, delimiter, hasHeader])
  const preview = useJobPreview('validatePreview', wanted)
  const made = preview.value
  useStaleReset(job, [input.pasted, choice, hasHeader])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('validateTable', { file: each, delimiter, hasHeader }, signal)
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
      canRun={sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error)}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="SAVE REPORT"
      onRun={run}
      footnote="Your original files are not changed"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and what is wrong shows here."
        >
          {made && (
            <>
              <p
                role="status"
                className={cn(
                  'mt-3.5 font-sans text-[14px]',
                  made.total ? 'text-egress' : 'text-local',
                )}
              >
                {made.total
                  ? `${made.total.toLocaleString('en')} ${made.total === 1 ? 'problem' : 'problems'} found`
                  : 'No problems found'}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 font-sans text-[12.5px] sm:grid-cols-5">
                {made.facts.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-faint">{label}</dt>
                    <dd className="text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
              {made.total > 0 && (
                <TablePreview
                  names={['Line', 'Problem']}
                  rows={made.findings.map(({ line, problem }) => [String(line), problem])}
                  total={made.total}
                  limit={made.findings.length}
                  wrap
                  label="Problems"
                  caption={
                    made.total > made.findings.length ? (
                      <p className="mt-2 font-sans text-[12.5px] leading-relaxed text-faint">
                        First {made.findings.length} shown · the report lists them all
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
            placeholder={'id,name,name\n1,Asha\n2,"José,Goa'}
          />
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cw-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Line numbers count every line of the file, as a text editor does.
          </p>
        </>
      }
    />
  )
}
