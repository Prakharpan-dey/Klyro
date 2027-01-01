import { useState } from 'react'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { Segmented } from '@/components/console/Segmented'
import { ColourInput } from '@/components/tool/EditPreview'
import { PagePreview } from '@/components/tool/PagePreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { matchesAccept } from '@/lib/fileMeta'
import { formatPageList, parsePageList } from '@/lib/pageRange'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGood } from '@/ops/batch'
import {
  addBackground,
  findCoveredPages,
  type Backdrop,
  type PictureFit,
} from '@/ops/pdf/stamps/background'
import type { OutputFile } from '@/ops/types'
import { usePicture } from '@/hooks/usePicture'
import { IMAGE_ACCEPT, SVG_ACCEPT } from '@/tools/types'
import { meta } from './meta'

const PICTURES = [...IMAGE_ACCEPT, ...SVG_ACCEPT]

/** Sharp enough for a full A4 page at about 200 dpi. */
const PICTURE_SIDE = 2400

const OBJECT_FIT = { cover: 'cover', contain: 'contain', stretch: 'fill' } as const

export default function BackgroundTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [kind, setKind] = useState<'colour' | 'picture'>('colour')
  const [colour, setColour] = useState('#fdf3dc')
  const [source, setSource] = useState<File>()
  const [wrongType, setWrongType] = useState(false)
  const [fit, setFit] = useState<PictureFit>('cover')
  const [opacity, setOpacity] = useState(100)
  const [scope, setScope] = useState<'all' | 'pages'>('all')
  const [range, setRange] = useState('1')
  const [page, setPage] = useState(0)
  useStaleReset(job, [kind, colour, source, fit, opacity, scope, range])
  const { picture, error: pictureError, busy } = usePicture(source, PICTURE_SIDE)

  const file = files.list[0]
  const pageCount = files.files[0]?.meta?.pages
  const parsed = scope === 'pages' ? parsePageList(range, pageCount ?? 9999) : undefined
  const pagesFor = (count: number) => {
    if (scope === 'all') return undefined
    const { pages, error } = parsePageList(range, count)
    if (error) throw new Error(error)
    return pages
  }

  const backdrop: Backdrop | undefined =
    kind === 'colour'
      ? { kind: 'colour', colour }
      : picture
        ? { kind: 'picture', picture, fit }
        : undefined
  // the preview stays on the last real page when a shorter file arrives
  const shown = Math.min(page, Math.max(0, (pageCount ?? 1) - 1))
  const affected = !parsed || parsed.pages.includes(shown)

  const run = () =>
    job.run(async (progress, signal) => {
      const results: PromiseSettledResult<OutputFile>[] = []
      for (const [i, item] of files.files.entries()) {
        signal.throwIfAborted()
        const at = (share: number, label: string) =>
          progress(i + Math.min(0.99, share), files.files.length, label)
        at(0, item.file.name)
        try {
          const pages = pagesFor(item.meta?.pages ?? 9999)
          const out = await addBackground(item.file, {
            backdrop: backdrop!,
            opacity: opacity / 100,
            pages,
          })
          const covered = await findCoveredPages(
            item.file,
            pages,
            (done, total, label) => at(done / total, label),
            signal,
          ).catch(() => {
            // the background is in place either way; this check only informs
            signal.throwIfAborted()
            return []
          })
          results.push({
            status: 'fulfilled',
            value: covered.length
              ? {
                  ...out,
                  warning: `Page${covered.length === 1 ? '' : 's'} ${formatPageList(covered)} of ${item.file.name} paint${covered.length === 1 ? 's' : ''} over the whole sheet, so the background is hidden there.`,
                }
              : out,
          })
        } catch (reason) {
          signal.throwIfAborted()
          results.push({ status: 'rejected', reason })
        }
      }
      progress(files.files.length, files.files.length, 'Done')
      return keepGood(files.list, results)
    })

  const underlay = !affected ? undefined : kind === 'colour' ? (
    <div className="size-full" style={{ backgroundColor: colour, opacity: opacity / 100 }} />
  ) : picture ? (
    <img
      src={picture.url}
      alt=""
      className="size-full"
      style={{ objectFit: OBJECT_FIT[fit], opacity: opacity / 100 }}
    />
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      cancellable
      workbench={
        file ? (
          <PagePreview
            file={file}
            page={shown}
            onPageChange={setPage}
            background="transparent"
            underlay={underlay}
            hint={affected ? undefined : 'This page is not in your list'}
          />
        ) : undefined
      }
      runLabel="ADD BACKGROUND"
      onRun={run}
      canRun={Boolean(backdrop) && !parsed?.error}
      footnote="Drawn underneath the page, so text stays on top and selectable"
      settings={
        <>
          <Field label="Behind the page">
            <Segmented
              label="Kind of background"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'colour', label: 'Colour' },
                { value: 'picture', label: 'Picture' },
              ]}
            />
          </Field>

          {kind === 'colour' ? (
            <Field label="Colour">
              <ColourInput value={colour} onChange={setColour} label="Background colour" />
            </Field>
          ) : (
            <>
              <Field label="Picture">
                <Dropzone
                  onFiles={([picked]) => {
                    const ok = matchesAccept(picked, PICTURES)
                    setWrongType(!ok)
                    if (ok) setSource(picked)
                  }}
                  accept={PICTURES}
                  multiple={false}
                  hint="JPG, PNG, WebP, HEIC or SVG"
                />
                <p
                  role="status"
                  className={`font-sans text-[12.5px] leading-relaxed ${wrongType || pictureError ? 'text-destructive' : 'text-dim'}`}
                >
                  {wrongType
                    ? 'That file is not a picture this tool can read'
                    : (pictureError ??
                      (busy
                        ? 'Reading the picture…'
                        : (source?.name ?? 'Choose a picture to carry on')))}
                </p>
              </Field>
              <Field label="Fit">
                <Segmented
                  label="How the picture fits the page"
                  value={fit}
                  onChange={setFit}
                  options={[
                    { value: 'cover', label: 'Fill' },
                    { value: 'contain', label: 'Fit' },
                    { value: 'stretch', label: 'Stretch' },
                  ]}
                />
                <p className="font-sans text-[12.5px] leading-relaxed text-faint">
                  {fit === 'cover'
                    ? 'Covers the page; what hangs over the edge is cut off'
                    : fit === 'contain'
                      ? 'All of the picture, with space left around it'
                      : 'Pulled to the shape of the page'}
                </p>
              </Field>
            </>
          )}

          <Field label="Opacity" aside={`${opacity}%`}>
            <Slider
              min={5}
              max={100}
              value={[opacity]}
              onValueChange={([v]) => setOpacity(v)}
              aria-label="Background opacity"
            />
          </Field>

          <Field label="Pages">
            <Segmented
              label="Pages to change"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'Every page' },
                { value: 'pages', label: 'Chosen' },
              ]}
            />
            {scope === 'pages' && (
              <>
                <Input
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  placeholder="1, 3-5"
                  aria-label="Page list"
                  aria-invalid={Boolean(parsed?.error)}
                  className="h-10 text-sm"
                />
                {parsed?.error && (
                  <p className="font-sans text-[12.5px] leading-relaxed text-destructive">
                    {parsed.error}
                  </p>
                )}
              </>
            )}
          </Field>

          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Scans, and exports that paint their own white paper, cover up anything behind them. The
            preview shows what will be visible, and such pages are named in the result.
          </p>
        </>
      }
    />
  )
}
