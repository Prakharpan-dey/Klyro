import { useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { DataPreview } from '@/components/tool/DataPreview'
import { DelimiterField, type DelimiterChoice } from '@/components/tool/DelimiterField'
import { SelectBox } from '@/components/tool/SelectBox'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TablePreview } from '@/components/tool/TablePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { useJobPreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { runData } from '@/ops/data/run'
import type { MergeOptions } from '@/ops/data/table/merge'
import { meta } from './meta'

type Join = Extract<MergeOptions, { kind: 'join' }>

const asOptions = (names: string[]) => names.map((name) => ({ value: name, label: name }))

export default function CsvMergeTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'pasted.csv')
  const { sources } = input
  const [choice, setChoice] = useState<DelimiterChoice>('auto')
  const [hasHeader, setHasHeader] = useState(true)
  const [kind, setKind] = useState<MergeOptions['kind']>('stack')
  const [by, setBy] = useState<'names' | 'place'>('names')
  const [addSource, setAddSource] = useState(false)
  const [left, setLeft] = useState('')
  const [right, setRight] = useState('')
  const [keep, setKeep] = useState<Join['keep']>('left')
  const [loose, setLoose] = useState(false)

  const delimiter = choice === 'auto' ? undefined : choice
  const joining = kind === 'join'
  const pair = joining && sources.length === 2

  const asked = useMemo(
    () => (pair ? { files: sources, delimiter, hasHeader } : undefined),
    [pair, sources, delimiter, hasHeader],
  )
  const found = useJobPreview('mergeColumns', asked)
  const [first = [], second = []] = (pair && !found.busy && found.value) || []
  // what was picked, or else the first name the two files share
  const shared = first.find((name) => second.includes(name))
  const leftKey = first.includes(left) ? left : (shared ?? first[0] ?? '')
  const rightKey = second.includes(right) ? right : (shared ?? second[0] ?? '')

  const options: MergeOptions | undefined = useMemo(() => {
    if (!joining) {
      // without names there is only the place to go by
      return { kind: 'stack', by: hasHeader ? by : 'place', addSource }
    }
    if (!leftKey || !rightKey) return undefined
    return { kind: 'join', left: leftKey, right: rightKey, keep, loose }
  }, [joining, hasHeader, by, addSource, leftKey, rightKey, keep, loose])

  const wanted = useMemo(
    () =>
      sources.length > 1 && options ? { files: sources, delimiter, hasHeader, options } : undefined,
    [sources, delimiter, hasHeader, options],
  )
  const preview = useJobPreview('mergePreview', wanted)
  const made = wanted && preview.value
  useStaleReset(job, [choice, hasHeader, options])

  const wrongCount = joining && sources.length > 2
  const problem = wrongCount
    ? 'Joining works on two files. Remove the others, or stack the rows instead'
    : (preview.error ?? (pair ? found.error : undefined))

  const run = () =>
    job.run(async (progress, signal) => {
      progress(0, 1, `${sources.length} files`)
      return runData('mergeTables', wanted!, signal)
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      sortable
      canRun={Boolean(made) && !preview.busy && !problem}
      intakeHint="Two or more .csv, .tsv or .txt files. Drag them into order."
      runLabel="MERGE"
      onRun={run}
      footnote="Your original files are not changed"
      workbench={
        <DataPreview
          input={input}
          problem={problem}
          busy={preview.busy || (pair && found.busy)}
          empty="Add two or more files, and the merged table shows here."
          notes={made?.notes}
        >
          {made ? (
            <TablePreview
              names={made.names}
              rows={made.rows}
              total={made.total}
              label="The merged table"
            />
          ) : (
            <p className="mt-3.5 font-sans text-[12.5px] text-faint">Add another file to merge.</p>
          )}
        </DataPreview>
      }
      settings={
        <>
          <Field label="How">
            <Segmented
              label="How"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'stack', label: 'Stack rows' },
                { value: 'join', label: 'Join two files' },
              ]}
            />
          </Field>
          {joining ? (
            <>
              {pair && first.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Match this column" htmlFor="cm-left">
                    <SelectBox
                      id="cm-left"
                      value={leftKey}
                      onChange={setLeft}
                      options={asOptions(first)}
                    />
                  </Field>
                  <Field label="With this one" htmlFor="cm-right">
                    <SelectBox
                      id="cm-right"
                      value={rightKey}
                      onChange={setRight}
                      options={asOptions(second)}
                    />
                  </Field>
                </div>
              )}
              <Field label="Keep">
                <Segmented
                  label="Keep"
                  value={keep}
                  onChange={setKeep}
                  options={[
                    { value: 'left', label: 'First file' },
                    { value: 'both', label: 'Matches only' },
                    { value: 'all', label: 'Everything' },
                  ]}
                />
              </Field>
              <SwitchRow
                id="cm-loose"
                label="Ignore capitals and outer spaces"
                checked={loose}
                onChange={setLoose}
              />
            </>
          ) : (
            <>
              {hasHeader && (
                <Field label="Line columns up by">
                  <Segmented
                    label="Line columns up by"
                    value={by}
                    onChange={setBy}
                    options={[
                      { value: 'names', label: 'Name' },
                      { value: 'place', label: 'Position' },
                    ]}
                  />
                </Field>
              )}
              <SwitchRow
                id="cm-source"
                label="Add a column with the file name"
                checked={addSource}
                onChange={setAddSource}
              />
            </>
          )}
          <DelimiterField value={choice} onChange={setChoice} />
          <SwitchRow
            id="cm-head"
            label="The first row holds the names"
            checked={hasHeader}
            onChange={setHasHeader}
          />
        </>
      }
    />
  )
}
