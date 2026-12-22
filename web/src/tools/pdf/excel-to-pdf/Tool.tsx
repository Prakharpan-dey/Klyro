import { SheetFields } from '@/components/tool/SheetFields'
import { useSheetParams } from '@/components/tool/useSheetParams'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { useFileJob } from '@/lib/useFileJob'
import { eachFile } from '@/ops/batch'
import { excelToPdf } from '@/ops/office/excelToPdf'
import { meta } from './meta'

export default function ExcelToPdfTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const sheet = useSheetParams()

  const run = () =>
    job.run(async (progress) => {
      return eachFile(files.list, (file) => excelToPdf(file, sheet.params, progress))
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="MAKE PDF"
      onRun={run}
      footnote="Values as they are stored: no colours, no charts, no formulas"
      settings={
        <>
          <SheetFields sheet={sheet} />
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Every sheet starts on a new page. Columns too wide for the paper are trimmed with an
            ellipsis, so nothing silently runs off the edge.
          </p>
        </>
      }
    />
  )
}
