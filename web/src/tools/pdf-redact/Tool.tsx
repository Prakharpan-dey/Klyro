import { useState } from 'react'
import { Field } from '@/components/console/Field'
import { BoxCanvas } from '@/components/console/BoxCanvas'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/components/tool/useStaleReset'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { plural } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { redactPdf, type FractionBox } from '@/ops/pdf/redact'
import { meta } from './meta'

const BLANK = { page: 0, boxes: [] as FractionBox[] }

export default function RedactTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [drawn, setDrawn] = useState<{ file?: File; page: number; boxes: FractionBox[] }>(BLANK)
  const [terms, setTerms] = useState('')
  const [dpi, setDpi] = useState(150)
  const [unseen, setUnseen] = useState<File>()

  const file = files.list[0]
  // boxes belong to the file they were drawn on; on another they would cover
  // the wrong things
  const { page, boxes } = drawn.file === file ? drawn : BLANK
  const draw = (change: Partial<typeof drawn>) => setDrawn({ file, page, boxes, ...change })
  const previewFailed = Boolean(file) && unseen === file
  const termList = terms
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  useStaleReset(job, [boxes, terms, dpi])
  const ready = Boolean(file) && (boxes.length > 0 || termList.length > 0)

  const run = () =>
    job.run(async (progress) => [await redactPdf(file, { boxes, terms: termList, dpi }, progress)])

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel="REDACT"
      onRun={run}
      canRun={ready}
      cancellable
      footnote="Redacted pages are rebuilt as images, so the covered text leaves the file"
      workbench={
        file && !previewFailed ? (
          <BoxCanvas
            key={files.files[0].id}
            file={file}
            page={page}
            onPageChange={(next) => draw({ page: next })}
            boxes={boxes}
            onBoxesChange={(next) => draw({ boxes: next })}
            onUnavailable={() => setUnseen(file)}
          />
        ) : undefined
      }
      outputLabel={file && !previewFailed ? 'D · Output' : undefined}
      settings={
        <>
          <Field
            label="Find and cover"
            aside={termList.length ? plural(termList.length, 'term') : ''}
          >
            <Input
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              placeholder="Priya Sharma, 4111 1111"
              aria-label="Terms to redact, separated by commas"
            />
          </Field>

          <Field label="Rebuild quality">
            <Segmented
              label="Rebuild quality"
              value={String(dpi)}
              onChange={(v) => setDpi(Number(v))}
              options={[
                { value: '110', label: 'Screen' },
                { value: '150', label: 'Normal' },
                { value: '220', label: 'Print' },
              ]}
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Only the pages you touch are rebuilt. Everywhere else keeps its selectable text and its
            original size. Search matches are case-insensitive, and separating terms with commas
            covers each of them. Words inside a picture or scan cannot be searched, so draw over
            those.
          </p>

          {previewFailed && (
            <p className="font-sans text-[12px] leading-relaxed text-destructive">
              This PDF cannot be previewed here, so drawing is unavailable. Searching for a term
              still works.
            </p>
          )}
        </>
      }
    />
  )
}
