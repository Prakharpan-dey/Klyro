import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Field } from '@/components/console/Field'
import { useFileJob } from '@/lib/useFileJob'
import { eachFile } from '@/ops/batch'
import { reversePdf } from '@/ops/pdf/arrange'
import { meta } from './meta'

export default function ReverseTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()

  const run = () =>
    job.run(async (progress) => {
      const out = await eachFile(files.list, async (file, i) => {
        progress(i, files.list.length, file.name)
        return reversePdf(file)
      })
      progress(files.list.length, files.list.length, 'Done')
      return out
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="REVERSE"
      onRun={run}
      settings={
        <Field label="What this does">
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            The last page becomes the first. Useful for scans made back to front, or documents in a
            right-to-left binding.
          </p>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Rotation and page size are preserved. Nothing else changes.
          </p>
        </Field>
      }
    />
  )
}
