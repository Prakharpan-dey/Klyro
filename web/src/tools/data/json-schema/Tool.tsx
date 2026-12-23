import { useDeferredValue, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { PasteBox } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview, useTextPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { cn } from '@/lib/utils'
import { eachFile } from '@/ops/batch'
import { runData } from '@/ops/data/run'
import { meta } from './meta'

export default function JsonSchemaTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [mode, setMode] = useState<'check' | 'make'>('check')
  const [data, setData] = useState('')
  const [schema, setSchema] = useState('')
  const [strict, setStrict] = useState(false)
  const checking = mode === 'check'
  const staged = files.list

  // typing stays smooth while the check catches up
  const first = useDeferredValue(data)
  const second = useDeferredValue(schema)
  const sources = useMemo(() => {
    if (staged.length) return staged
    const pasted = checking
      ? [
          ['The data', first],
          ['The schema', second],
        ]
      : [['pasted', first]]
    return pasted.flatMap(([name, text]) => (text.trim() ? [new File([text], name)] : []))
  }, [staged, checking, first, second])

  // pasted text says which is which; for files it is worked out, and can be turned round
  const [turned, setTurned] = useState<{ files: File[]; schemaAt: 0 | 1 }>()
  const schemaAt = !staged.length ? 1 : turned?.files === staged ? turned.schemaAt : undefined
  const pair = useMemo(
    () => (checking && sources.length === 2 ? { files: sources, schemaAt } : undefined),
    [checking, sources, schemaAt],
  )
  const check = useJobPreview('schemaPreview', pair)
  const sample = useMemo(
    () => (!checking && sources.length ? { file: sources[0], strict } : undefined),
    [checking, sources, strict],
  )
  const making = useTextPreview('makeSchema', sample)
  useStaleReset(job, [data, schema, mode, strict, schemaAt ?? null])

  const active = checking ? check : making
  const checked = pair && check.value
  const made = sample && making.value
  const problem =
    checking && sources.length > 2
      ? 'Checking takes two files: the data and its schema. Remove the others'
      : active.error

  const run = () =>
    job.run((progress, signal) => {
      if (checking) {
        progress(0, 1, 'Checking')
        return runData('checkSchema', { files: sources, schemaAt }, signal)
      }
      return eachFile(
        sources,
        (each, i) => {
          progress(i, sources.length, each.name)
          return runData('makeSchema', { file: each, strict }, signal)
        },
        signal,
      )
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      needsFiles={false}
      canRun={
        !problem &&
        !active.busy &&
        (checking ? Boolean(checked?.total) : Boolean(made) || sources.length > 1)
      }
      intakeHint={
        checking
          ? 'Two files: the data and its schema. Or paste both instead.'
          : 'A .json or .jsonl file. Or paste a sample instead.'
      }
      runLabel={checking ? 'SAVE PROBLEMS' : 'SAVE SCHEMA'}
      onRun={run}
      footnote="Read and checked in this tab"
      workbench={
        <DataPreview
          input={{ sources }}
          problem={problem}
          busy={active.busy}
          empty={
            checking
              ? 'Add the data and its schema, and whether they fit shows here.'
              : 'Add a file or paste some JSON, and its schema shows here.'
          }
          notes={checking ? checked?.notes : made?.warning ? [made.warning] : []}
        >
          {checking ? (
            checked ? (
              <>
                <p
                  role="status"
                  className={cn(
                    'mt-3.5 font-sans text-[14px]',
                    checked.total ? 'text-egress' : 'text-local',
                  )}
                >
                  {checked.total
                    ? `${checked.total.toLocaleString('en')} ${checked.total === 1 ? 'problem' : 'problems'} found`
                    : 'The data fits the schema'}
                </p>
                {staged.length > 0 && (
                  <p className="mt-1 font-sans text-[12px] text-dim">
                    {checked.data}, checked against the schema {checked.schema}{' '}
                    <button
                      type="button"
                      onClick={() =>
                        setTurned({ files: staged, schemaAt: checked.schemaAt === 0 ? 1 : 0 })
                      }
                      className="text-primary underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      Swap them
                    </button>
                  </p>
                )}
                {checked.total > 0 && (
                  <TablePreview
                    names={['Where', 'Problem']}
                    rows={checked.problems.map(({ path, problem }) => [path, problem])}
                    total={checked.total}
                    limit={checked.problems.length}
                    wrap
                    label="Problems"
                  />
                )}
              </>
            ) : (
              <p className="mt-3.5 font-sans text-[12.5px] text-faint">
                Add the other one: checking needs both the data and its schema.
              </p>
            )
          ) : (
            made && <TextPreview text={made.text} partial={made.partial} label="the schema" />
          )}
        </DataPreview>
      }
      settings={
        <>
          <Field label="What to do">
            <Segmented
              label="What to do"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'check', label: 'Check data' },
                { value: 'make', label: 'Make a schema' },
              ]}
            />
          </Field>
          {!staged.length && (
            <>
              <PasteBox
                id="paste"
                label={checking ? 'Or paste the data' : 'Or paste a sample'}
                value={data}
                onChange={setData}
                placeholder={'{"id": 7, "email": "asha@example.com"}'}
              />
              {checking && (
                <PasteBox
                  id="paste-schema"
                  label="And the schema"
                  value={schema}
                  onChange={setSchema}
                  placeholder={
                    '{"type": "object", "required": ["id"],\n "properties": {"id": {"type": "integer"}}}'
                  }
                />
              )}
            </>
          )}
          {checking ? (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Drafts 4, 7, 2019-09 and 2020-12 are understood. A schema that points to another
              website cannot be used, because nothing is fetched.
            </p>
          ) : (
            <>
              <SwitchRow
                id="js-strict"
                label="Turn away keys not in the sample"
                checked={strict}
                onChange={setStrict}
              />
              <p className="font-sans text-[12px] leading-relaxed text-faint">
                A key that every record has becomes required. The more records in the sample, the
                better the schema fits.
              </p>
            </>
          )}
        </>
      }
    />
  )
}
