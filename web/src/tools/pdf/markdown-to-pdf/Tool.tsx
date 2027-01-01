import { useEffect, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { useFileJob } from '@/hooks/useFileJob'
import { markdownToPdf, type MarkdownPdfParams } from '@/ops/office/markdownToPdf'
import { meta } from './meta'

const EXAMPLE = '# Title\n\nSome **bold** text and a [link](https://example.com).\n\n- a list'

export default function MarkdownToPdfTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [text, setText] = useState('')
  const [unread, setUnread] = useState<File>()
  const [pageSize, setPageSize] = useState<MarkdownPdfParams['pageSize']>('a4')
  const [family, setFamily] = useState<MarkdownPdfParams['family']>('helvetica')
  const [size, setSize] = useState(11)
  const [marginMm, setMarginMm] = useState(20)
  const [name, setName] = useState('document')
  useStaleReset(job, [text, pageSize, family, size, marginMm, name])
  const file = files.list[0]

  // a dropped file fills the box, where it can still be changed
  useEffect(() => {
    if (!file) return
    let live = true
    file
      .text()
      .then((content) => {
        if (!live) return
        // a picture or a PDF with the wrong ending, which would print as junk
        // eslint-disable-next-line no-control-regex
        if (/^%PDF-|[\0-\x08\x0e-\x1a\x1c-\x1f]/.test(content)) {
          setUnread(file)
          return
        }
        setText(content)
        setName(file.name.replace(/\.[^.]+$/, ''))
      })
      .catch(() => live && setUnread(file))
    return () => {
      live = false
    }
  }, [file])

  const run = () =>
    job.run(async (progress) => {
      const title =
        name
          .trim()
          .replace(/\.pdf$/i, '')
          .replace(/[\\/:*?"<>|]+/g, '-') || 'document'
      return [
        await markdownToPdf(
          { text, name: `${title}.md`, size: new Blob([text]).size },
          { pageSize, family, size, marginMm },
          progress,
        ),
      ]
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      intakeHint="Drop a .md file, or just type below. A file is optional here."
      runLabel="MAKE PDF"
      onRun={run}
      needsFiles={false}
      canRun={Boolean(text.trim())}
      footnote={text.trim() ? `${text.length} characters` : 'Type or drop some Markdown first'}
      settings={
        <>
          <Field label="Markdown" htmlFor="mtp-text">
            <Textarea
              id="mtp-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              placeholder={EXAMPLE}
              spellCheck={false}
              className="max-h-96 min-h-40 font-mono text-sm"
            />
            {unread && unread === file && (
              <p role="alert" className="font-sans text-[12.5px] leading-relaxed text-destructive">
                {unread.name} could not be read as text.
              </p>
            )}
          </Field>

          <Field label="Page size">
            <Segmented
              label="Page size"
              value={pageSize}
              onChange={setPageSize}
              options={[
                { value: 'a4', label: 'A4' },
                { value: 'letter', label: 'Letter' },
              ]}
            />
          </Field>

          <Field label="Font">
            <Segmented
              label="Font"
              value={family}
              onChange={setFamily}
              options={[
                { value: 'helvetica', label: 'Sans' },
                { value: 'times', label: 'Serif' },
                { value: 'courier', label: 'Mono' },
              ]}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Size" aside={`${size} pt`}>
              <Slider
                min={8}
                max={16}
                value={[size]}
                onValueChange={([v]) => setSize(v)}
                aria-label="Text size"
              />
            </Field>
            <Field label="Margin" aside={`${marginMm} mm`}>
              <Slider
                min={10}
                max={40}
                value={[marginMm]}
                onValueChange={([v]) => setMarginMm(v)}
                aria-label="Margin"
              />
            </Field>
          </div>

          <Field label="Output name" htmlFor="mtp-name" aside=".pdf">
            <Input
              id="mtp-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 text-sm"
            />
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Latin and Hindi letters. HTML is printed as text, and pictures as their description.
          </p>
        </>
      }
    />
  )
}
