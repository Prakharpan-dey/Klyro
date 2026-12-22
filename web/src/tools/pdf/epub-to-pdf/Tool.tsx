import { LayoutFields } from '@/components/tool/LayoutFields'
import { useLayoutParams } from '@/components/tool/useLayoutParams'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useFileJob } from '@/lib/useFileJob'
import { eachFile } from '@/ops/batch'
import { epubToPdf } from '@/ops/office/epub'
import { meta } from './meta'

export default function EpubToPdfTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const layout = useLayoutParams()

  const run = () =>
    job.run(async (progress) => {
      return eachFile(files.list, (file) => epubToPdf(file, layout.params, progress))
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="MAKE PDF"
      onRun={run}
      cancellable
      footnote="Chapters in the order the book sets them"
      settings={
        <>
          <LayoutFields layout={layout} />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            The text is laid out fresh at the size you choose, so it will not match the ebook page
            for page. Cover art and illustrations are left behind.
          </p>
        </>
      }
    />
  )
}
