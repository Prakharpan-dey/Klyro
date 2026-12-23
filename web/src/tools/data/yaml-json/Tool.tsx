import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteField } from '@/components/tool/PasteField'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

type Target = 'json' | 'yaml'

export default function YamlJsonTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [to, setTo] = useState<Target>('json')
  const [indent, setIndent] = useState<'2' | '4' | '0'>('2')
  const input = useDataInput(files, to === 'json' ? 'pasted.yaml' : 'pasted.json')
  const file = input.sources[0]

  // a dropped .json can only be meant to become YAML, and the other way round
  const dropped = files.list[0]
  const [lastDropped, setLastDropped] = useState(dropped)
  if (dropped !== lastDropped) {
    setLastDropped(dropped)
    if (dropped) setTo(/\.(json|jsonl|ndjson)$/i.test(dropped.name) ? 'yaml' : 'json')
  }

  const spaces = Number(indent)
  useStaleReset(job, [input.pasted, to, indent])
  const wanted = useMemo(() => file && { file, to, indent: spaces }, [file, to, spaces])
  const preview = useTextPreview('yamlJson', wanted)
  const made = preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        (each, i) => {
          progress(i, input.sources.length, each.name)
          return runData('yamlJson', { file: each, to, indent: spaces }, signal)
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
      intakeHint="A .yaml, .yml or .json file. Or paste the text instead."
      runLabel={to === 'json' ? 'MAKE JSON' : 'MAKE YAML'}
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={preview.error}
          busy={preview.busy}
          empty="Add a file or paste some text, and the result shows here."
          notes={made?.warning ? [made.warning] : []}
        >
          {made && <TextPreview text={made.text} partial={made.partial} label="the result" />}
        </DataPreview>
      }
      settings={
        <>
          <Field label="Convert">
            <Segmented
              label="Convert"
              value={to}
              onChange={setTo}
              options={[
                { value: 'json', label: 'YAML → JSON' },
                { value: 'yaml', label: 'JSON → YAML' },
              ]}
            />
          </Field>
          <PasteField
            input={input}
            label={to === 'json' ? 'Or paste YAML' : 'Or paste JSON'}
            placeholder={
              to === 'json'
                ? 'name: klyro\nports:\n  - 80\n  - 443'
                : '{"name": "klyro", "ports": [80, 443]}'
            }
          />
          <Field label="Indent">
            <Segmented
              label="Indent"
              value={to === 'yaml' && indent === '0' ? '2' : indent}
              onChange={setIndent}
              options={[
                { value: '2', label: '2 spaces' },
                { value: '4', label: '4 spaces' },
                // YAML is built on its indent and cannot do without
                ...(to === 'json' ? [{ value: '0' as const, label: 'One line' }] : []),
              ]}
            />
          </Field>
          {to === 'json' && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Comments are left out, because JSON has no place for them.
            </p>
          )}
        </>
      }
    />
  )
}
