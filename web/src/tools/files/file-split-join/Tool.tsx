import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import type { OutputFile } from '@/ops/types'
import { describeMissing, joinParts, partSize, splitFile, type SplitPlan } from '@/ops/files/split'
import { createZip } from '@/ops/files/zip'
import { meta } from './meta'

type Mode = 'split' | 'join'
type By = 'size' | 'count'

const MB = 1024 * 1024

export default function FileSplitJoinTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [mode, setMode] = useState<Mode>('split')
  const [by, setBy] = useState<By>('size')
  const [sizeMb, setSizeMb] = useState('25')
  const [count, setCount] = useState('4')
  const [bundle, setBundle] = useState(false)

  const plan: SplitPlan =
    by === 'size'
      ? { by: 'size', bytes: Number(sizeMb) * MB }
      : { by: 'count', parts: Number(count) }
  const planOk =
    by === 'size' ? Number(sizeMb) > 0 : Number.isInteger(Number(count)) && Number(count) >= 2
  const first = files.list[0]
  const preview =
    mode === 'split' && first && planOk
      ? (() => {
          const size = partSize(first.size, plan)
          const n = Math.ceil(first.size / size)
          return `${first.name} → ${n} part${n === 1 ? '' : 's'} of up to ${formatBytes(size)}`
        })()
      : undefined

  // a greyed-out button alone does not say what to change
  const unnumbered = files.list.filter((f) => !/\.\d{3,}$/.test(f.name))
  const problem =
    mode === 'join'
      ? unnumbered.length
        ? `${unnumbered.map((f) => f.name).join(', ')} ${unnumbered.length === 1 ? 'is' : 'are'} not a numbered part (name.001, name.002 …).`
        : files.list.length === 1
          ? 'Add the other parts too; joining needs at least two.'
          : undefined
      : planOk
        ? undefined
        : by === 'size'
          ? 'Enter a part size above 0 MB.'
          : 'Enter a whole number of parts, 2 or more.'

  const run = () =>
    job.run(async (progress, signal) => {
      if (mode === 'join') {
        progress(0, 1, 'Joining')
        const { file, missing } = joinParts(files.list)
        progress(1, 1, 'Done')
        return [
          {
            file,
            sourceName: `${files.list.length} parts`,
            sourceSize: file.size,
            note: `${files.list.length} parts`,
            warning: missing.length
              ? `${describeMissing(missing)} not added, so this file is incomplete. Add the missing parts and join again.`
              : undefined,
          },
        ]
      }

      const out: OutputFile[] = []
      for (const [i, file] of files.list.entries()) {
        progress(i, files.list.length, file.name)
        const parts = splitFile(file, file.name, plan)
        out.push(
          ...parts.map((part, k) => ({
            file: part,
            sourceName: file.name,
            sourceSize: file.size,
            note: `part ${k + 1} of ${parts.length}`,
          })),
        )
        if (bundle) {
          // stored, not deflated: the parts are going to be unzipped and joined anyway
          const zipped = await createZip(parts, {
            level: 'store',
            name: `${file.name}-parts`,
            signal,
            onProgress: (f) => progress(i + f, files.list.length, `Zipping ${file.name}`),
          })
          out.push({
            file: zipped.file,
            sourceName: file.name,
            sourceSize: file.size,
            note: `all ${parts.length} parts`,
          })
        }
      }
      progress(files.list.length, files.list.length, 'Done')
      return out
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel={mode === 'split' ? 'SPLIT' : 'JOIN'}
      onRun={run}
      canRun={!problem && (mode === 'split' || files.list.length > 1)}
      cancellable
      intakeHint={mode === 'split' ? 'The file to cut up' : 'All the parts: name.001, name.002 …'}
      footnote={
        problem ??
        preview ??
        (mode === 'join'
          ? 'Put back in the order of their numbers, whatever order you drop them in.'
          : 'Cut in this tab. Nothing is uploaded.')
      }
      settings={
        <>
          <Field label="Mode">
            <Segmented
              label="Mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'split', label: 'Split' },
                { value: 'join', label: 'Join' },
              ]}
            />
          </Field>

          {mode === 'split' ? (
            <>
              <Field label="Cut by">
                <Segmented
                  label="Cut by"
                  value={by}
                  onChange={setBy}
                  options={[
                    { value: 'size', label: 'Part size' },
                    { value: 'count', label: 'Part count' },
                  ]}
                />
              </Field>

              {by === 'size' ? (
                <Field label="Each part up to" htmlFor="split-size" aside="MB">
                  <Input
                    id="split-size"
                    type="number"
                    min={0.01}
                    step="any"
                    inputMode="decimal"
                    value={sizeMb}
                    onChange={(e) => setSizeMb(e.target.value)}
                    aria-invalid={!planOk}
                    className="h-10 text-sm"
                  />
                </Field>
              ) : (
                <Field label="Number of parts" htmlFor="split-count">
                  <Input
                    id="split-count"
                    type="number"
                    min={2}
                    step={1}
                    inputMode="numeric"
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    aria-invalid={!planOk}
                    className="h-10 text-sm"
                  />
                </Field>
              )}

              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="split-zip" className="font-sans text-[12.5px] text-soft">
                  Also bundle the parts into one .zip
                </Label>
                <Switch id="split-zip" checked={bundle} onCheckedChange={setBundle} />
              </div>

              <p className="font-sans text-[12px] leading-relaxed text-faint">
                A megabyte here is 1,048,576 bytes, the size most upload limits mean. Parts join
                back with this tool, 7-Zip, or <code>copy /b</code> and <code>cat</code>.
              </p>
            </>
          ) : (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              Gaps in the numbering are reported. A missing last part cannot be noticed from the
              names alone, so check the joined size against the original if you know it.
            </p>
          )}
        </>
      }
    />
  )
}
