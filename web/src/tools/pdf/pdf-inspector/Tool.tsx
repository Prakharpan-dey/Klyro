import { useState } from 'react'
import { Link } from 'react-router'
import { Field } from '@/components/console/Field'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { useFileJob } from '@/hooks/useFileJob'
import {
  inspectionToText,
  inspectPdfContents,
  type PdfInspection,
} from '@/ops/pdf/inspect/inspector'
import { baseName } from '@/ops/names'
import { Findings } from './Findings'
import { meta } from './meta'

export default function InspectorTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [found, setFound] = useState<{ file: File; report: PdfInspection }>()
  const file = files.list[0]
  // findings belong to the file they were read from
  const report = found && found.file === file ? found.report : undefined

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, file.name)
      const result = await inspectPdfContents(file)
      setFound({ file, report: result })
      progress(1, 1, 'Done')
      return [
        {
          file: new File([inspectionToText(result)], `${baseName(file.name)}-inspection.txt`, {
            type: 'text/plain',
          }),
          sourceName: file.name,
          sourceSize: file.size,
        },
      ]
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={report && <Findings key={report.name} report={report} />}
      runLabel="INSPECT"
      onRun={run}
      footnote="Reading happens here; nothing is sent anywhere"
      settings={
        <Field label="What you get">
          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Fonts, images, page boxes and what takes up the space, on screen and as a text file. The
            author and dates are in{' '}
            <Link to="/tools/pdf-metadata" className="text-foreground underline">
              View Metadata
            </Link>
            .
          </p>
        </Field>
      }
    />
  )
}
