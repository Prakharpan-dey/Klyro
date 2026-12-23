import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { JsonMistake } from '@/components/tool/JsonMistake'
import { PasteField } from '@/components/tool/PasteField'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import type { FlattenOptions } from '@/ops/data/json/flatten'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonFlattenTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.json')
  const [way, setWay] = useState<'flat' | 'nested'>('flat')
  const [separator, setSeparator] = useState<'.' | '_' | '/' | '__'>('.')
  const [lists, setLists] = useState<FlattenOptions['lists']>('spread')
  const back = way === 'nested'
  const options: FlattenOptions = useMemo(() => ({ separator, lists }), [separator, lists])
  const file = input.sources[0]

  useStaleReset(job, [input.pasted, options, back])
  const wanted = useMemo(() => file && { file, options, back }, [file, options, back])
  const preview = useTextPreview('flattenJson', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('flattenJson', { file: each, options, back }, signal)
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
      intakeHint="A .json or .jsonl file. Or paste the JSON instead."
      runLabel={back ? 'SAVE NESTED' : 'SAVE FLAT'}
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
          empty="Add a file or paste some JSON, and the result shows here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && <TextPreview text={made.text} partial={made.partial} label="the result" />}
        </DataPreview>
      }
      settings={
        <>
          <Field label="Make it">
            <Segmented
              label="Make it"
              value={way}
              onChange={setWay}
              options={[
                { value: 'flat', label: 'Flat' },
                { value: 'nested', label: 'Nested' },
              ]}
            />
          </Field>
          <PasteField
            input={input}
            label="Or paste JSON"
            placeholder={
              back
                ? '{"user.name": "Asha", "user.tags.0": "new"}'
                : '{"user": {"name": "Asha", "tags": ["new"]}}'
            }
          />
          <Field label="Between the steps of a key">
            <Segmented
              label="Between the steps of a key"
              value={separator}
              onChange={setSeparator}
              options={[
                { value: '.', label: '.' },
                { value: '_', label: '_' },
                { value: '__', label: '__' },
                { value: '/', label: '/' },
              ]}
            />
          </Field>
          {!back && (
            <Field label="Lists">
              <Segmented
                label="Lists"
                value={lists}
                onChange={setLists}
                options={[
                  { value: 'spread', label: 'A key per item' },
                  { value: 'keep', label: 'Keep whole' },
                ]}
              />
            </Field>
          )}
        </>
      }
    />
  )
}
