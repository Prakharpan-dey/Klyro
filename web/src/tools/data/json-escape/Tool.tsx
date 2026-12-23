import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { JsonMistake } from '@/components/tool/JsonMistake'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import type { EscapeOptions } from '@/ops/data/json/escape'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonEscapeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.txt')
  const [way, setWay] = useState<'escape' | 'text'>('escape')
  const [quotes, setQuotes] = useState(true)
  const [ascii, setAscii] = useState(false)
  const back = way === 'text'
  const options: EscapeOptions = useMemo(() => ({ quotes, ascii }), [quotes, ascii])
  const file = input.sources[0]

  useStaleReset(job, [input.pasted, options, back])
  const wanted = useMemo(() => file && { file, options, back }, [file, options, back])
  const preview = useTextPreview('escapeJson', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('escapeJson', { file: each, options, back }, signal)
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
      intakeHint="A text file. Or paste the text instead."
      runLabel={back ? 'SAVE TEXT' : 'SAVE STRING'}
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          help={
            preview.error &&
            input.head && <JsonMistake text={input.head.text} message={preview.error} />
          }
          busy={preview.busy}
          empty="Add a file or paste some text, and the result shows here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && <TextPreview text={made.text} partial={made.partial} label="the result" />}
        </DataPreview>
      }
      settings={
        <>
          <Field label="Turn">
            <Segmented
              label="Turn"
              value={way}
              onChange={setWay}
              options={[
                { value: 'escape', label: 'Text → string' },
                { value: 'text', label: 'String → text' },
              ]}
            />
          </Field>
          <PasteField
            input={input}
            label={back ? 'Or paste the string' : 'Or paste the text'}
            placeholder={back ? '"She said \\"hi\\"\\nand left"' : 'She said "hi"\nand left'}
          />
          {!back && (
            <>
              <SwitchRow
                id="je-quotes"
                label="Put quotes around it"
                checked={quotes}
                onChange={setQuotes}
              />
              <SwitchRow
                id="je-ascii"
                label="Write é and 😀 as codes"
                checked={ascii}
                onChange={setAscii}
              />
            </>
          )}
        </>
      }
    />
  )
}
