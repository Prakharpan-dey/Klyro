import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { CsvStyleFields } from '@/components/tool/CsvStyleFields'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useCsvStyle } from '@/hooks/useCsvStyle'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useTableHead } from '@/hooks/useTableHead'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { quoteNotes } from '@/ops/data/table/header'
import { formulaNote, writeTable, type TableStyle } from '@/ops/data/table/write'
import { meta } from './meta'

export default function CsvDelimiterTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const csv = useCsvStyle(';')
  const [quoteAll, setQuoteAll] = useState(false)
  const [lineEnding, setLineEnding] = useState<'windows' | 'unix'>('windows')
  const { table, partial, problem, delimiter, notes: early } = useTableHead(input, choice)

  const style: TableStyle = useMemo(
    () => ({
      ...csv.style,
      quote: quoteAll ? 'all' : 'needed',
      lineEnding: lineEnding === 'windows' ? '\r\n' : '\n',
    }),
    [csv.style, quoteAll, lineEnding],
  )
  useStaleReset(job, [input.pasted, choice, style])

  const text = useMemo(
    () =>
      table &&
      writeTable(table.rows, { ...style, mark: false }, (i) => !table.quotedBlanks?.has(i)),
    [table, style],
  )
  const notes = [
    ...early,
    ...quoteNotes(table?.problems ?? [], partial),
    table && !partial && !style.safe ? formulaNote(table.rows) : undefined,
  ].filter((note) => note !== undefined)

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (file, i) => {
          progress(i, input.sources.length, file.name)
          return runData('changeDelimiter', { file, delimiter, style }, signal)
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
      canRun={input.sources.length > 1 || Boolean(table)}
      intakeHint="A .csv, .tsv or .txt file. Or paste the rows instead."
      runLabel="CHANGE IT"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={problem}
          empty="Add a file or paste some rows, and the new text shows here."
          notes={notes}
        >
          {text !== undefined && <TextPreview text={text} partial={partial} label="the new text" />}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste rows"
            placeholder={'name,price\nTea,"1,50"\nMilk,"0,99"'}
          />
          <DelimiterField value={choice} onChange={setChoice} found={table?.delimiter} />
          <CsvStyleFields csv={csv} />
          <SwitchRow
            id="cd-quote"
            label="Put quotes around every cell"
            checked={quoteAll}
            onChange={setQuoteAll}
          />
          <Field label="Line endings">
            <Segmented
              label="Line endings"
              value={lineEnding}
              onChange={setLineEnding}
              options={[
                { value: 'windows', label: 'Windows' },
                { value: 'unix', label: 'Mac, Linux' },
              ]}
            />
          </Field>
        </>
      }
    />
  )
}
