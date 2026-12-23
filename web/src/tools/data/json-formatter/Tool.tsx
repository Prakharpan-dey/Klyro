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
import type { JsonStyle } from '@/ops/data/json/print'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

type Layout = '2' | '4' | 'tab' | 'none'

const INDENTS: Record<Layout, JsonStyle['indent']> = { '2': 2, '4': 4, tab: '\t', none: 0 }

export default function JsonFormatterTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.json')
  const [layout, setLayout] = useState<Layout>('2')
  const [sortKeys, setSortKeys] = useState(false)
  const file = input.sources[0]

  const style: JsonStyle = useMemo(
    () => ({ indent: INDENTS[layout], sortKeys }),
    [layout, sortKeys],
  )
  useStaleReset(job, [input.pasted, style])
  const wanted = useMemo(() => file && { file, style }, [file, style])
  const preview = useTextPreview('formatJson', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('formatJson', { file: each, style }, signal)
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
      needsFiles={false}
      canRun={input.sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error)}
      intakeHint="A .json or .jsonl file. Or paste the JSON instead."
      runLabel="SAVE JSON"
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
          empty="Add a file or paste some JSON, and it is laid out and checked here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && (
            <>
              <p className="mt-3.5 font-sans text-[12.5px] text-local">This is valid JSON.</p>
              <TextPreview text={made.text} partial={made.partial} label="the JSON" />
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste JSON"
            placeholder={'{"id":12345678901234567890,"tags":["a","b"]}'}
          />
          <Field label="Layout">
            <Segmented
              label="Layout"
              value={layout}
              onChange={setLayout}
              options={[
                { value: '2', label: '2 spaces' },
                { value: '4', label: '4 spaces' },
                { value: 'tab', label: 'Tabs' },
                { value: 'none', label: 'Smallest' },
              ]}
            />
          </Field>
          <SwitchRow id="jf-sort" label="Sort the keys" checked={sortKeys} onChange={setSortKeys} />
        </>
      }
    />
  )
}
