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
import { plural } from '@/lib/format'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { PROFILE_NAMES, profileRows } from '@/ops/data/table/profile'
import { meta } from './meta'

export default function CsvAnalyzerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const { sources } = input
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)

  const delimiter = choice === 'auto' ? undefined : choice
  const file = sources[0]
  const wanted = useMemo(() => file && { file, delimiter, hasHeader }, [file, delimiter, hasHeader])
  const preview = useJobPreview('analysePreview', wanted)
  const made = preview.value
  const rows = useMemo(() => profileRows(made?.profiles ?? []), [made])
  useStaleReset(job, [input.pasted, choice, hasHeader])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('analyseTable', { file: each, delimiter, hasHeader }, signal)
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
      runLabel="SAVE ANALYSIS"
      onRun={run}
      footnote="Read and worked out in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some rows, and each column is summed up here."
          notes={made?.notes}
        >
          {made && (
            <>
              <p className="mt-3.5 font-sans text-[12.5px] text-local">
                {plural(made.total, 'row')} · {plural(made.profiles.length, 'column')}
              </p>
              <TablePreview
                names={PROFILE_NAMES}
                rows={rows}
                total={rows.length}
                limit={rows.length}
                label="Each column summed up"
                caption={<></>}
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
            placeholder={'item,price\nTea,1.50\nMilk,0.99\nTea,2.00'}
          />
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="ca-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Middle is the value in the centre once they are put in order, also called the median. A
            few very large values do not pull it up the way they do an average.
          </p>
        </>
      }
    />
  )
}
