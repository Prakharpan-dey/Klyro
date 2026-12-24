import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { eachFile } from '@/ops/batch'
import { pdfToHtml, type HtmlShape } from '@/ops/pdf/convert/toHtml'
import { meta } from './meta'

export default function PdfToHtmlTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [shape, setShape] = useState<HtmlShape>('text')
  useStaleReset(job, [shape])

  const run = () =>
    job.run((progress, signal) =>
      eachFile(files.list, (file) => pdfToHtml(file, { shape }, progress, signal), signal),
    )

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      runLabel="MAKE HTML"
      onRun={run}
      footnote="Read in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Make">
            <Segmented
              label="Make"
              value={shape}
              onChange={setShape}
              options={[
                { value: 'text', label: 'Flowing text' },
                { value: 'pages', label: 'Pages as they are' },
              ]}
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            {shape === 'text'
              ? 'Headings, paragraphs and lists, as wide as the screen it is read on. Pictures are left out.'
              : 'Each page is a picture with its words laid over it, so they can be selected. The file is larger.'}
          </p>
        </>
      }
    />
  )
}
