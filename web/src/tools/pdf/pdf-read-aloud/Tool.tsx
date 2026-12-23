import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { VoiceFields } from '@/components/tool/VoiceFields'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Button } from '@/components/ui/button'
import { useFileJob } from '@/hooks/useFileJob'
import { useSpeech } from '@/hooks/useSpeech'
import { extractText } from '@/ops/pdf/core/text'
import { speechParts } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { meta } from './meta'

const NO_PAGES: string[] = []

export default function ReadAloudTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [pages, setPages] = useState<{ file?: File; text: string[] }>({ text: [] })
  const [reached, setReached] = useState<{ file?: File; page: number }>({ page: 0 })
  const file = files.list[0]
  const text = pages.file === file ? pages.text : NO_PAGES

  // every page in pieces, and where each page starts among them
  const { parts, starts } = useMemo(() => {
    const parts: string[] = []
    const starts = text.map((page) => {
      const start = parts.length
      parts.push(...speechParts(page))
      return start
    })
    return { parts, starts }
  }, [text])
  const speech = useSpeech(text.join(' ').slice(0, 2000))
  const { at, stop } = speech
  const speaking = at !== undefined
  const pageAt = (part: number) => starts.findLastIndex((start) => start <= part)
  const hasWords = (page: number) => (starts[page + 1] ?? parts.length) > starts[page]
  // playback position belongs to the file it started on
  const current = speaking ? pageAt(at) : reached.file === file ? reached.page : 0

  // the voice belongs to the file it was started for
  useEffect(() => stop(), [file]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = () =>
    job.run(async (progress) => {
      const extracted = await extractText(file, progress)
      setPages({ file, text: extracted })
      return [
        {
          file: new File([extracted.join('\n\n')], `${file.name.replace(/\.pdf$/i, '')}.txt`, {
            type: 'text/plain',
          }),
          sourceName: file.name,
          sourceSize: file.size,
          note: `${extracted.length} pp`,
        },
      ]
    })

  const play = (page: number) => {
    setReached({ file, page })
    speech.read(parts, starts[page])
  }

  const workbench = text.length ? (
    <Panel
      label="C · Pages"
      tone="deep"
      meta={
        <span className={speaking ? 'text-primary' : 'text-dim'}>
          {speaking ? `Reading page ${current + 1}` : `${text.length} pages ready`}
        </span>
      }
    >
      <div className="mt-3.5 flex flex-wrap gap-2">
        {text.map((page, index) => (
          <button
            key={index}
            type="button"
            disabled={!speech.voice || !hasWords(index)}
            onClick={() => play(index)}
            title={page.slice(0, 120) || 'No text on this page'}
            aria-label={`Read page ${index + 1}`}
            className={cn(
              'h-10 w-10 border text-[11px] transition-colors disabled:opacity-40',
              index === current && speaking
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-line-soft bg-well text-dim hover:border-primary hover:text-foreground',
            )}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <p className="mt-3 font-sans text-[12px] leading-relaxed text-faint">
        Pages with no selectable text are greyed out; a scan has pictures of words, not words.
      </p>
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="READ THE FILE"
      onRun={load}
      canRun={Boolean(file)}
      footnote="Read by a voice on this device · online voices are never used"
      settings={
        <>
          <VoiceFields speech={speech} />

          <Field label="Reading">
            <div className="flex gap-2">
              <Button
                onClick={() => play(current)}
                disabled={!speech.voice || !parts.length || speaking}
                className="flex-1 tracking-[0.1em]"
              >
                PLAY
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setReached({ file, page: current })
                  stop()
                }}
                disabled={!speaking}
                className="tracking-[0.1em]"
              >
                STOP
              </Button>
            </div>
          </Field>

          <p className="font-sans text-[12.5px] leading-relaxed text-soft">
            Press "read the file" to pull the text out, then play. Click any page number to jump
            there. Reading continues to the end of the document.
          </p>
        </>
      }
    />
  )
}
