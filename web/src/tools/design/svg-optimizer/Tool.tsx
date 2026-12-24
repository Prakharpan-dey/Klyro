import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { DataPreview } from '@/components/tool/DataPreview'
import { JsonMistake } from '@/components/tool/JsonMistake'
import { PasteField } from '@/components/tool/PasteField'
import { SwitchRow } from '@/components/tool/SwitchRow'
import { TextPreview } from '@/components/tool/TextPreview'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { ValueRows } from '@/components/tool/ValueRows'
import { useDataInput } from '@/hooks/useDataInput'
import { useFileJob } from '@/hooks/useFileJob'
import { usePreview } from '@/hooks/useJobPreview'
import { useStaleReset } from '@/hooks/useStaleReset'
import { useToolFiles } from '@/hooks/useToolFiles'
import { formatBytes } from '@/lib/format'
import { eachFile } from '@/ops/batch'
import { count } from '@/ops/dev/made'
import { differentPieces } from '@/ops/design/files/compare'
import type { SvgOptions } from '@/ops/design/files/svg'
import { svgOutput, type DesignInput, type DesignResult } from '@/ops/design/jobs'
import { runDesign } from '@/ops/design/run'
import { decodeImage } from '@/ops/image/engine/raster'
import { SliderField } from '@/components/tool/SliderField'
import { svgToPng } from '@/lib/svgPicture'
import { meta } from './meta'

const SIDE = 600
/** How many of a thousand pieces look different when both are drawn; nothing when they cannot be. */
async function difference(before: string, after: string): Promise<number | undefined> {
  try {
    const [a, b] = await Promise.all(
      [before, after].map(async (svg) => (await decodeImage(await svgToPng(svg, SIDE))).raster),
    )
    return differentPieces(a, b)
  } catch {
    return undefined
  }
}

const UNSURE =
  'The two could not be drawn and compared here, so look at the result before you use it.'
const DIFFERENT =
  'Drawn and compared, some of it looks different. Look closely; more digits may help.'

function Compared({ made }: { made: DesignResult<'svg'> }) {
  const [seen, setSeen] = useState<{ of: string; other?: number }>()
  const { before, after, drawn, facts } = made
  useEffect(() => {
    let live = true
    void difference(before, drawn).then((other) => live && setSeen({ of: after, other }))
    return () => {
      live = false
    }
  }, [before, after, drawn])
  const known = seen?.of === after ? seen : undefined
  // as pictures and never in the page itself, so that nothing in them can run
  const address = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`
  return (
    <>
      <div className="mt-3.5 grid grid-cols-2 gap-3">
        {[
          { label: 'Before', svg: before },
          { label: 'After', svg: after },
        ].map(({ label, svg }) => (
          <figure key={label} className="min-w-0">
            <div className="flex h-56 items-center justify-center border border-line-soft bg-[repeating-conic-gradient(#fff_0_25%,#e8e8e8_0_50%)] bg-[length:16px_16px] p-3">
              <img
                src={address(svg)}
                alt={`The drawing ${label.toLowerCase()}`}
                className="size-full object-contain"
              />
            </div>
            <figcaption className="mt-1 readout text-[10px] text-faint normal-case">
              {label} · {formatBytes(new Blob([svg]).size)}
            </figcaption>
          </figure>
        ))}
      </div>
      {known && (
        <p
          role="status"
          className={`mt-2 font-sans text-[12.5px] ${known.other === 0 ? 'text-local' : 'text-egress'}`}
        >
          {known.other === undefined
            ? UNSURE
            : known.other
              ? DIFFERENT
              : 'Drawn and compared: they look the same.'}
          {facts.moves && ' Only the first moment is compared, and not how it moves.'}
        </p>
      )}
    </>
  )
}

export default function SvgOptimizerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const input = useDataInput(files, 'drawing.svg')
  const [options, setOptions] = useState<SvgOptions>({
    digits: 3,
    scripts: true,
    titles: true,
    scale: false,
  })
  const change = (value: Partial<SvgOptions>) => setOptions({ ...options, ...value })
  const file = input.sources[0]
  useStaleReset(job, [input.pasted, options])
  const wanted = useMemo(() => (file ? { file, options } : undefined), [file, options])
  const preview = usePreview<DesignInput<'svg'>, DesignResult<'svg'>>(
    (each, signal) => runDesign('svg', each, signal),
    wanted,
  )
  const made = wanted && preview.value

  const run = () =>
    job.run((progress, signal) =>
      eachFile(
        input.sources,
        async (each, i) => {
          progress(i, input.sources.length, each.name)
          const one = await runDesign('svg', { file: each, options }, signal)
          const other = await difference(one.before, one.drawn)
          return svgOutput(each, one, other === undefined ? UNSURE : other ? DIFFERENT : undefined)
        },
        signal,
      ),
    )
  const saved =
    made && made.before.length
      ? Math.round((1 - new Blob([made.after]).size / new Blob([made.before]).size) * 100)
      : 0

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      cancellable
      needsFiles={false}
      canRun={input.sources.length > 1 || (Boolean(made) && !preview.busy && !preview.error)}
      intakeHint="One or more SVG files. Or paste the code of one."
      runLabel="SAVE SMALLER SVG"
      onRun={run}
      footnote="Read and written in this tab"
      workbench={
        <DataPreview
          input={input}
          problem={file ? preview.error : undefined}
          help={
            preview.error &&
            input.head && <JsonMistake text={input.head.text} message={preview.error} />
          }
          busy={preview.busy}
          empty="Add an SVG or paste its code, and the smaller one shows here."
          notes={made?.notes ?? []}
        >
          {made && (
            <>
              <p className="mt-3.5 font-display text-3xl text-foreground">
                {Math.abs(saved)}%{' '}
                <span className="font-sans text-[13px] text-dim">
                  {saved < 0 ? 'larger' : 'smaller'}
                </span>
              </p>
              <Compared made={made} />
              <ValueRows
                label="What is in it"
                rows={[
                  {
                    label: 'Taken out',
                    value: made.removed.join(', ') || 'Only spaces and digits',
                    plain: true,
                  },
                  {
                    label: 'Holds',
                    value: [
                      count(made.facts.shapes, 'shape'),
                      count(made.facts.points, 'point'),
                      made.facts.texts ? count(made.facts.texts, 'text') : '',
                      made.facts.pictures ? count(made.facts.pictures, 'picture') : '',
                    ]
                      .filter(Boolean)
                      .join(', '),
                    note: made.facts.pictures
                      ? 'Pictures made of pixels are most of the size, and stay as they are'
                      : undefined,
                    plain: true,
                  },
                  ...(made.facts.colours.length
                    ? [
                        {
                          label: 'Colours',
                          value: made.facts.colours.join(' '),
                          show: (
                            <span className="flex flex-wrap gap-1.5">
                              {made.facts.colours.slice(0, 24).map((hex) => (
                                <span
                                  key={hex}
                                  className="inline-flex items-center gap-1 text-[11px]"
                                >
                                  <span
                                    aria-hidden
                                    className="size-3.5 border border-line"
                                    style={{ background: hex }}
                                  />
                                  {hex}
                                </span>
                              ))}
                            </span>
                          ),
                        },
                      ]
                    : []),
                  ...(made.facts.fonts.length
                    ? [
                        {
                          label: 'Fonts',
                          value: made.facts.fonts.join(', '),
                          note: 'Shown only where they are installed',
                          plain: true,
                        },
                      ]
                    : []),
                ]}
              />
              <TextPreview text={made.after} partial={false} label="the smaller SVG" wrap />
            </>
          )}
        </DataPreview>
      }
      settings={
        <>
          <PasteField
            input={input}
            label="Or paste the code"
            placeholder={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">…</svg>'}
            prose
          />
          <SliderField
            label="Digits after the point"
            value={options.digits}
            onChange={(digits) => change({ digits })}
            max={6}
          />
          <Field label="Take out">
            <div className="flex flex-col gap-2.5">
              <SwitchRow
                id="so-scripts"
                label="Scripts, and all that is no drawing"
                checked={options.scripts}
                onChange={(scripts) => change({ scripts })}
              />
              <SwitchRow
                id="so-titles"
                label="Titles, which screen readers say aloud"
                checked={!options.titles}
                onChange={(out) => change({ titles: !out })}
              />
              <SwitchRow
                id="so-scale"
                label="Width and height, so that it fills its place"
                checked={options.scale}
                onChange={(scale) => change({ scale })}
              />
            </div>
          </Field>
        </>
      }
    />
  )
}
