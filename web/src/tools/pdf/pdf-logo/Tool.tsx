import { useEffect, useState } from 'react'
import { AnchorPicker } from '@/components/console/AnchorPicker'
import { Dropzone } from '@/components/console/Dropzone'
import { Field } from '@/components/console/Field'
import { PagePlacer } from '@/components/console/PagePlacer'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { matchesAccept } from '@/lib/fileMeta'
import { parsePageList } from '@/lib/pageRange'
import { useFileJob } from '@/hooks/useFileJob'
import { keepGood } from '@/ops/batch'
import type { Anchor } from '@/ops/pdf/core/stamp'
import type { OutputFile } from '@/ops/types'
import { IMAGE_ACCEPT, SVG_ACCEPT } from '@/tools/types'
import { meta } from './meta'
import { boxOn, logoPng, placeLogo, readPageSizes, spotAt, spotOf, type Spot } from './place'
import { usePicture } from '@/hooks/usePicture'

type Scope = 'this' | 'all' | 'rest' | 'pages'

const PICTURES = [...IMAGE_ACCEPT, ...SVG_ACCEPT]
const PREVIEW_SIDE = 1000
const A4 = { width: 595, height: 842 }

const ANCHORS: Anchor[] = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'center',
  'bottom-right',
]

export default function LogoTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const [source, setSource] = useState<File>()
  const [wrongType, setWrongType] = useState(false)
  const [spot, setSpot] = useState<Spot>(() => spotAt('top-right', 0.2))
  const [opacity, setOpacity] = useState(100)
  const [scope, setScope] = useState<Scope>('all')
  const [range, setRange] = useState('1')
  const [turned, setTurned] = useState(0)
  const [read, setRead] = useState<{ file: File; sizes: (typeof A4)[] }>()
  useStaleReset(job, [source, spot, opacity, scope, range, scope === 'this' && turned])
  const { picture, error: pictureError, busy } = usePicture(source, PREVIEW_SIDE, true)

  const file = files.list[0]
  useEffect(() => {
    if (!file) return
    let live = true
    readPageSizes(file)
      .then((sizes) => live && setRead({ file, sizes }))
      // the placement panel already says when a file cannot be opened
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [file])

  const sizes = read?.file === file ? read?.sizes : undefined
  const pageCount = sizes?.length ?? files.files[0]?.meta?.pages ?? 1
  // a shorter file dropped later must not leave the panel past its last page
  const page = Math.min(turned, pageCount - 1)
  const aspect = picture ? picture.width / picture.height : 1
  const box = boxOn(sizes?.[page] ?? A4, spot, aspect)
  const parsed = scope === 'pages' ? parsePageList(range, pageCount) : undefined
  const anchor = ANCHORS.find((name) => {
    const at = spotAt(name, spot.w)
    return Math.abs(at.x - spot.x) < 0.005 && Math.abs(at.y - spot.y) < 0.005
  })

  const pagesFor = (count: number) => {
    if (scope === 'all') return Array.from({ length: count }, (_, i) => i)
    if (scope === 'this') return page < count ? [page] : []
    if (scope === 'rest') {
      if (count < 2) throw new Error('it has one page, and the first page is left out')
      return Array.from({ length: count - 1 }, (_, i) => i + 1)
    }
    const { pages, error } = parsePageList(range, count)
    if (error) throw new Error(error)
    return pages
  }

  const onlyFirst = scope === 'rest' && files.list.length === 1 && pageCount < 2

  const run = () =>
    job.run(async (progress, signal) => {
      const png = await logoPng(source!, spot, aspect)
      const results: PromiseSettledResult<OutputFile>[] = []
      for (const [i, item] of files.list.entries()) {
        signal.throwIfAborted()
        progress(i, files.list.length, item.name)
        try {
          const value = await placeLogo(item, {
            png,
            aspect,
            spot,
            opacity: opacity / 100,
            pagesFor,
          })
          results.push({ status: 'fulfilled', value })
        } catch (reason) {
          results.push({ status: 'rejected', reason })
        }
      }
      progress(files.list.length, files.list.length, 'Done')
      return keepGood(files.list, results)
    })

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      cancellable
      workbench={
        file ? (
          <PagePlacer
            file={file}
            page={page}
            onPageChange={setTurned}
            box={box}
            onBoxChange={(next) => setSpot(spotOf(next))}
            src={picture?.url}
            aspect={aspect}
            name="Logo"
            opacity={opacity / 100}
          />
        ) : undefined
      }
      runLabel="ADD LOGO"
      onRun={run}
      canRun={Boolean(picture) && !parsed?.error && !onlyFirst}
      footnote={
        picture
          ? 'Drawn on top of the page; the text underneath stays selectable'
          : 'Choose a logo first'
      }
      settings={
        <>
          <Field label="Logo">
            <Dropzone
              onFiles={([picked]) => {
                const ok = matchesAccept(picked, PICTURES)
                setWrongType(!ok)
                if (ok) setSource(picked)
              }}
              accept={PICTURES}
              multiple={false}
              hint="PNG or SVG for a see-through logo; JPG, WebP and HEIC work too"
            />
            <p
              role="status"
              className={`font-sans text-[12.5px] leading-relaxed ${wrongType || pictureError ? 'text-destructive' : 'text-dim'}`}
            >
              {wrongType
                ? 'That file is not a picture this tool can read'
                : (pictureError ??
                  (busy ? 'Reading the picture…' : (source?.name ?? 'No logo chosen yet')))}
            </p>
          </Field>

          <Field label="Position" aside={anchor ? undefined : 'Placed by hand'}>
            {/* no cell is pressed once the logo has been dragged off its corner */}
            <AnchorPicker
              value={anchor ?? ('' as Anchor)}
              onChange={(next) => setSpot(spotAt(next, spot.w))}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Size" aside={`${Math.round(spot.w * 100)}% wide`}>
              <Slider
                min={4}
                max={100}
                value={[Math.round(spot.w * 100)]}
                onValueChange={([v]) => setSpot((s) => ({ ...s, w: v / 100 }))}
                aria-label="Logo width, as a share of the page"
              />
            </Field>
            <Field label="Opacity" aside={`${opacity}%`}>
              <Slider
                min={5}
                max={100}
                value={[opacity]}
                onValueChange={([v]) => setOpacity(v)}
                aria-label="Logo opacity"
              />
            </Field>
          </div>

          <Field label="Pages">
            <Segmented
              label="Pages to stamp"
              value={scope}
              onChange={setScope}
              className="flex-wrap"
              options={[
                { value: 'all', label: 'Every' },
                { value: 'this', label: 'This' },
                { value: 'rest', label: 'Not first' },
                { value: 'pages', label: 'Chosen' },
              ]}
            />
            {scope === 'pages' ? (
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
            ) : (
              <p
                className={`font-sans text-[12.5px] leading-relaxed ${onlyFirst ? 'text-destructive' : 'text-faint'}`}
              >
                {onlyFirst
                  ? 'This PDF has one page, so nothing would be stamped'
                  : scope === 'all'
                    ? 'Every page, in the same spot'
                    : scope === 'this'
                      ? `Only page ${page + 1}, the one shown in the placement panel`
                      : 'All but the first page'}
              </p>
            )}
          </Field>

          {files.list.length > 1 && (
            <p className="font-sans text-[12px] leading-relaxed text-faint">
              All {files.list.length} files get this placement. The panel shows the first one; on
              pages of another size the logo keeps its shape and its corner.
            </p>
          )}
        </>
      }
    />
  )
}
