import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatBytes } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { CREATE_LIMIT, createZip, zipFileName, type ZipLevel } from '@/ops/files/zip'
import { meta } from './meta'

export default function ZipCreateTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [level, setLevel] = useState<ZipLevel>('normal')
  const [name, setName] = useState('')

  const total = files.list.reduce((n, f) => n + f.size, 0)
  const tooBig = total > CREATE_LIMIT
  // a single file names the archive after itself; several fall back to "archive"
  const fallback = files.list.length === 1 ? files.list[0].name.replace(/\.[^.]+$/, '') : 'archive'
  const archiveName = zipFileName(name || fallback)

  const run = () =>
    job.run(async (progress, signal) => {
      const out = await createZip(files.list, {
        level,
        name: archiveName,
        signal,
        onProgress: (f, label) => progress(f, 1, label),
      })
      progress(1, 1, 'Done')
      return [
        {
          file: out.file,
          sourceName: `${out.count} files`,
          sourceSize: out.inputSize,
          note: `${out.count} file${out.count === 1 ? '' : 's'}`,
          warning: out.renamed
            ? `${out.renamed} file${out.renamed === 1 ? ' shared a name' : 's shared names'} with another, so a number was added rather than overwrite it.`
            : undefined,
        },
      ]
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes
      runLabel="MAKE ZIP"
      onRun={run}
      canRun={!tooBig}
      cancellable
      intakeHint="Any files, any type"
      footnote={
        tooBig
          ? `${formatBytes(total)} staged. A zip built in a tab tops out at 2 GB.`
          : 'Built in this tab. Nothing is uploaded.'
      }
      settings={
        <>
          <Field label="Compression">
            <Segmented
              label="Compression"
              value={level}
              onChange={setLevel}
              options={[
                { value: 'store', label: 'Store' },
                { value: 'normal', label: 'Normal' },
                { value: 'max', label: 'Max' },
              ]}
            />
          </Field>

          <Field label="Archive name" htmlFor="zip-name" aside={archiveName}>
            <Input
              id="zip-name"
              value={name}
              placeholder={fallback}
              onChange={(e) => setName(e.target.value)}
              className="h-10 text-sm"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Store is fastest and right for photos, video and other files that are already
            compressed. Max squeezes text and spreadsheets a little further and takes longer.
          </p>
        </>
      }
    />
  )
}
