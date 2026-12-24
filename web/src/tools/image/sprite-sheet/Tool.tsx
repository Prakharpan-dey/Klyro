import { useEffect, useMemo, useRef, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { SliderField } from '@/components/tool/SliderField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextField } from '@/components/tool/TextField'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useFileJob } from '@/hooks/useFileJob'
import { useStaleReset } from '@/hooks/useStaleReset'
import { isThumbnail, useThumbnails, type Thumbnail } from '@/hooks/useThumbnails'
import { useToolFiles } from '@/hooks/useToolFiles'
import { canvasProblem } from '@/ops/image/edit/combine'
import {
  classNames,
  drawSheetPage,
  makeSheets,
  makeSprites,
  planSheet,
  planSprites,
  TOO_LARGE,
  type SheetOptions,
  type SheetPaper,
  type SpriteLayout,
} from '@/ops/image/edit/sprite'
import type { Context } from '@/ops/image/engine/pipeline'
import { meta } from './meta'

const CHECKER =
  'repeating-conic-gradient(var(--color-line) 0% 25%, transparent 0% 50%) 50% / 14px 14px'

/** The first page as it will be, drawn small. */
function FirstPage({ files, options }: { files: File[]; options: SheetOptions }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const plan = useMemo(() => planSheet(files.length, options), [files.length, options])
  useEffect(() => {
    let live = true
    const timer = setTimeout(async () => {
      const page = document.createElement('canvas')
      page.width = plan.width
      page.height = plan.height
      await drawSheetPage(page.getContext('2d') as Context, files, plan, 0, options)
      const shown = canvas.current
      if (!live || !shown) return
      shown.width = 700
      shown.height = Math.round((700 * plan.height) / plan.width)
      const ctx = shown.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(page, 0, 0, shown.width, shown.height)
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [files, plan, options])
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="The first page"
      className="mx-auto mt-3.5 block h-auto max-h-[560px] max-w-full border border-line bg-white"
    />
  )
}

export default function SpriteSheetTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const thumbs = useThumbnails(files.list, 200)
  const [make, setMake] = useState<'sprites' | 'contact'>('sprites')
  const [layout, setLayout] = useState<SpriteLayout>('packed')
  const [gap, setGap] = useState(2)
  const [lead, setLead] = useState('icon')
  const [dense, setDense] = useState(false)
  const [columns, setColumns] = useState(4)
  const [names, setNames] = useState(true)
  const [paper, setPaper] = useState<SheetPaper>('a4')
  const [landscape, setLandscape] = useState(false)
  const [title, setTitle] = useState('')
  const [as, setAs] = useState<'pdf' | 'jpg'>('pdf')

  const sprites = make === 'sprites'
  const entries = files.list.map((file) => thumbs.get(file))
  const ready = entries.filter(isThumbnail) as Thumbnail[]
  const failed = files.list.filter((_, i) => entries[i] && !isThumbnail(entries[i]))
  const loaded = files.list.length > 0 && ready.length === files.list.length
  const plan = sprites && loaded ? planSprites(ready, layout, gap) : undefined
  const problem = plan ? canvasProblem(plan) : null
  const classes = classNames(
    files.list.map((file) => file.name),
    lead,
  )
  const sheet = useMemo<SheetOptions>(
    () => ({ columns, names, paper, landscape, title }),
    [columns, names, paper, landscape, title],
  )
  const pages = sprites ? 0 : planSheet(files.list.length, sheet).pages.length
  useStaleReset(job, [make, layout, gap, lead, dense, sheet, as, files.list])

  const run = () =>
    job.run((progress, signal) =>
      sprites
        ? makeSprites(files.list, plan!, classes, dense ? 2 : 1, progress)
        : makeSheets(files.list, sheet, as, progress, signal),
    )

  const workbench = files.list.length ? (
    <Panel
      label="C · Preview"
      tone="deep"
      meta={
        sprites ? (
          plan && <span className="text-local">{`${plan.width} × ${plan.height} px`}</span>
        ) : (
          <span className="text-local">{pages === 1 ? '1 page' : `Page 1 of ${pages}`}</span>
        )
      }
    >
      {!sprites ? (
        <FirstPage files={files.list} options={sheet} />
      ) : plan ? (
        <div className="mt-3.5 flex justify-center">
          <div
            className="relative max-w-full border border-line-soft"
            style={{
              aspectRatio: `${plan.width} / ${plan.height}`,
              width: `min(100%, ${(420 * plan.width) / plan.height}px)`,
              background: CHECKER,
            }}
          >
            {plan.places.map((p, i) => (
              <img
                key={files.files[i]?.id ?? i}
                src={ready[i].url}
                alt=""
                title={classes[i]}
                draggable={false}
                className="absolute"
                style={{
                  left: `${(p.x / plan.width) * 100}%`,
                  top: `${(p.y / plan.height) * 100}%`,
                  width: `${(p.width / plan.width) * 100}%`,
                  height: `${(p.height / plan.height) * 100}%`,
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        !failed.length && <p className="mt-3.5 font-sans text-[12.5px] text-faint">Reading…</p>
      )}
      {sprites && problem && (
        <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
          {TOO_LARGE}
        </p>
      )}
      {failed.length > 0 && (
        <p role="alert" className="mt-3 font-sans text-[12.5px] text-egress">
          {failed.map((file) => file.name).join(', ')} could not be read as a picture.
          {sprites && ` Remove ${failed.length === 1 ? 'it' : 'them'} to go on.`}
        </p>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      sortable
      cancellable={!sprites}
      compareSizes={false}
      workbench={workbench}
      runLabel={sprites ? 'MAKE THE SPRITE SHEET' : 'MAKE THE CONTACT SHEET'}
      onRun={run}
      canRun={!sprites || (loaded && !problem)}
      intakeHint="The pictures. Drag to set the order. SVG → PNG first turns drawn icons into these."
      footnote="Drawn in this tab. Nothing is uploaded."
      settings={
        <>
          <Field label="Make">
            <Segmented
              label="Make"
              value={make}
              onChange={setMake}
              options={[
                { value: 'sprites', label: 'Sprites' },
                { value: 'contact', label: 'Contact sheet' },
              ]}
            />
          </Field>
          {sprites ? (
            <>
              <Field label="Layout">
                <Segmented
                  label="Layout"
                  value={layout}
                  onChange={setLayout}
                  options={[
                    { value: 'packed', label: 'Packed' },
                    { value: 'row', label: 'Row' },
                    { value: 'column', label: 'Column' },
                  ]}
                />
              </Field>
              <SliderField label="Gap" value={gap} onChange={setGap} max={32} unit=" px" />
              <TextField
                id="ss-lead"
                label="Classes start with"
                value={lead}
                onChange={setLead}
                aside={`.${classes[0] ?? `${lead || 'icon'}-name`}`}
              />
              <SwitchRow
                id="ss-dense"
                label="Pictures are twice as large as they are shown"
                checked={dense}
                onChange={setDense}
              />
            </>
          ) : (
            <>
              <SliderField
                label="Pictures in a row"
                value={columns}
                onChange={setColumns}
                min={1}
                max={10}
              />
              <SwitchRow
                id="ss-names"
                label="File names under them"
                checked={names}
                onChange={setNames}
              />
              <TextField
                id="ss-title"
                label="Heading"
                value={title}
                onChange={setTitle}
                placeholder="none"
              />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Paper">
                  <Segmented
                    label="Paper"
                    value={paper}
                    onChange={setPaper}
                    options={[
                      { value: 'a4', label: 'A4' },
                      { value: 'letter', label: 'Letter' },
                    ]}
                  />
                </Field>
                <Field label="Save as">
                  <Segmented
                    label="Save as"
                    value={as}
                    onChange={setAs}
                    options={[
                      { value: 'pdf', label: 'PDF' },
                      { value: 'jpg', label: 'JPG' },
                    ]}
                  />
                </Field>
              </div>
              <SwitchRow
                id="ss-wide"
                label="Paper on its side"
                checked={landscape}
                onChange={setLandscape}
              />
            </>
          )}
        </>
      }
    />
  )
}
