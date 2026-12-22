import { useEffect, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel, ReadoutRow } from '@/components/console/Panel'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { formatDuration } from '@/lib/format'
import { useFileJob } from '@/lib/useFileJob'
import { readGifInfo, type GifInfo } from '@/ops/image/gifDecode'
import { extractGifFrames, frameName, keptFrames } from './extract'
import { baseName } from '@/ops/pdf/load'
import { meta } from './meta'

interface Read {
  file: File
  info?: GifInfo
  url?: string
  error?: string
}

function ordinal(n: number): string {
  const tens = n % 100
  const suffix =
    tens >= 11 && tens <= 13
      ? 'th'
      : n % 10 === 1
        ? 'st'
        : n % 10 === 2
          ? 'nd'
          : n % 10 === 3
            ? 'rd'
            : 'th'
  return `${n}${suffix}`
}

function loopText(loops: number | undefined): string {
  if (loops === undefined) return 'plays once'
  if (loops === 0) return 'loops forever'
  return `plays ${loops + 1} times`
}

export default function GifFramesTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const [read, setRead] = useState<Read | null>(null)
  const [everyText, setEveryText] = useState('1')

  useEffect(() => {
    if (!file) return
    let live = true
    const url = URL.createObjectURL(file)
    file
      .arrayBuffer()
      .then((buffer) => {
        if (!live) return
        try {
          setRead({ file, url, info: readGifInfo(new Uint8Array(buffer)) })
        } catch (e) {
          setRead({ file, url, error: e instanceof Error ? e.message : String(e) })
        }
      })
      .catch(() => live && setRead({ file, error: 'This file could not be read.' }))
    return () => {
      live = false
      URL.revokeObjectURL(url)
    }
  }, [file])

  const current = read && read.file === file ? read : null
  const info = current?.info
  const every = Math.max(1, Math.round(Number(everyText)) || 1)
  const kept = info ? keptFrames(info.frameCount, every).length : 0

  const run = () =>
    job.run(async (progress, signal) => [
      await extractGifFrames(file, every, info!.frameCount, progress, signal),
    ])

  const workbench = file ? (
    <Panel
      label="C · Animation"
      meta={
        info ? (
          <span className="text-foreground">
            {info.frameCount} frame{info.frameCount === 1 ? '' : 's'}
          </span>
        ) : current?.error ? (
          <span className="text-destructive">Unreadable</span>
        ) : (
          <span className="text-dim">Reading…</span>
        )
      }
    >
      {info && current?.url && (
        <div className="mt-3.5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
          <div className="flex justify-center bg-well p-2">
            <img
              src={current.url}
              alt={`${file.name}, playing`}
              className="max-h-[360px] max-w-full object-contain [image-rendering:auto]"
            />
          </div>
          <div className="readout text-[11px] text-faint">
            <ReadoutRow label="Frames" value={info.frameCount} />
            <ReadoutRow label="Size" value={`${info.width} × ${info.height}`} />
            <ReadoutRow
              label="Duration"
              value={
                info.duration >= 1000 ? formatDuration(info.duration / 1000) : `${info.duration} ms`
              }
            />
            <ReadoutRow label="Loop" value={loopText(info.loops)} />
            <ReadoutRow label="Saving" value={`${kept} PNG${kept === 1 ? '' : 's'}`} />
          </div>
        </div>
      )}
      {current?.error && (
        <p role="alert" className="mt-3 font-sans text-[12.5px] text-destructive">
          {current.error}
        </p>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      compareSizes={false}
      workbench={workbench}
      runLabel="SAVE FRAMES"
      onRun={run}
      canRun={Boolean(info) && kept > 0}
      intakeHint="One GIF at a time."
      footnote={
        info
          ? `Saved as ${frameName(baseName(file.name), 0, info.frameCount)} onward, in one zip`
          : 'Each frame is saved as a full PNG, in one zip'
      }
      settings={
        <>
          <Field
            label="Keep every"
            htmlFor="gif-every"
            aside={every === 1 ? 'frame' : `${ordinal(every)} frame`}
          >
            <Input
              id="gif-every"
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              value={everyText}
              onChange={(e) => setEveryText(e.target.value)}
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            1 keeps them all. 2 keeps the first, third, fifth and so on, handy for long animations
            where neighbouring frames barely differ. Numbers in the file names stay the frame’s
            place in the original.
          </p>
        </>
      }
    />
  )
}
