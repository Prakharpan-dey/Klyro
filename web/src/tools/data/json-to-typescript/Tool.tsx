import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteField } from '@/components/tool/PasteField'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { Input } from '@/components/ui/input'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import type { TypeOptions } from '@/ops/data/convert/typescript'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonToTypescriptTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.json')
  const [root, setRoot] = useState('')
  const [style, setStyle] = useState<TypeOptions['style']>('interface')
  const file = input.sources[0]

  const options: TypeOptions = useMemo(
    () => ({ root: root.trim() || 'Root', style }),
    [root, style],
  )
  useStaleReset(job, [input.pasted, options])
  const wanted = useMemo(() => file && { file, options }, [file, options])
  const preview = useTextPreview('jsonToTypes', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('jsonToTypes', { file: each, options }, signal)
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
      runLabel="MAKE TYPES"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some JSON, and the types show here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && <TextPreview text={made.text} partial={made.partial} label="the types" />}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste JSON"
            placeholder={
              '[\n  {"id": 7, "name": "Asha"},\n  {"id": 8, "name": null, "admin": true}\n]'
            }
          />
          <Field label="Name of the outer type" htmlFor="ts-root">
            <Input
              id="ts-root"
              value={root}
              onChange={(e) => setRoot(e.target.value)}
              placeholder="Root"
              className="h-10 text-sm"
            />
          </Field>
          <Field label="Write as">
            <Segmented
              label="Write as"
              value={style}
              onChange={setStyle}
              options={[
                { value: 'interface', label: 'Interface' },
                { value: 'type', label: 'Type' },
              ]}
            />
          </Field>
        </>
      }
    />
  )
}
