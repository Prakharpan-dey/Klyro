import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/hooks/useToolFiles'
import { Slider } from '@/components/ui/slider'
import { useFileJob } from '@/hooks/useFileJob'
import {
  formatPalette,
  formatShare,
  inkFor,
  type PaletteFormat,
} from '@/ops/image/formats/colorFormats'
import { createCanvas, toBlob, type Context } from '@/ops/image/engine/pipeline'
import { medianCut, type Swatch } from '@/ops/image/engine/pixels'
import { decodeImage, type Decoded } from '@/ops/image/engine/raster'
import { copyText } from '@/lib/copyText'
import { CopyButton } from '@/components/tool/CopyButton'
import { meta } from './meta'

/** Plenty for finding the main colours, and quick to split. */
const SAMPLE_SIDE = 400

const FORMATS: { value: PaletteFormat; label: string }[] = [
  { value: 'hex', label: 'HEX list' },
  { value: 'css', label: 'CSS vars' },
  { value: 'json', label: 'JSON' },
]

async function swatchStrip(swatches: Swatch[], name: string): Promise<File> {
  const cell = 200
  const band = 52
  const canvas = createCanvas(cell * swatches.length, cell + band)
  const ctx = canvas.getContext('2d') as Context
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  swatches.forEach((s, i) => {
    const x = i * cell
    ctx.fillStyle = s.hex
    ctx.fillRect(x, 0, cell, cell)
    ctx.fillStyle = inkFor(s.rgb)
    ctx.font = '500 15px ui-monospace, Menlo, Consolas, monospace'
    ctx.fillText(formatShare(s.share), x + cell / 2, cell - 20)
    ctx.fillStyle = '#111111'
    ctx.font = '500 18px ui-monospace, Menlo, Consolas, monospace'
    ctx.fillText(s.hex.toUpperCase(), x + cell / 2, cell + band / 2)
  })
  const blob = await toBlob(canvas, 'image/png')
  const base = name.replace(/\.[^.]+$/, '') || 'image'
  return new File([blob], `${base}-palette.png`, { type: 'image/png' })
}

export default function ImagePaletteTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const [count, setCount] = useState(6)
  const [format, setFormat] = useState<PaletteFormat>('hex')
  const [decoded, setDecoded] = useState<{ file: File; value?: Decoded; error?: string }>()

  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file, SAMPLE_SIDE)
      .then((value) => live && setDecoded({ file, value }))
      .catch(
        () =>
          live &&
          setDecoded({
            file,
            error: `${file.name} could not be read as a picture. It may be damaged.`,
          }),
      )
    return () => {
      live = false
    }
  }, [file])

  const source = file && decoded?.file === file ? decoded.value : undefined
  const error = file && decoded?.file === file ? decoded.error : undefined
  const swatches = useMemo(() => (source ? medianCut(source.raster, count) : []), [source, count])
  const text = formatPalette(swatches, format)

  const run = () =>
    job.run(async (progress) => {
      progress(0, 1, 'Drawing swatches')
      const strip = await swatchStrip(swatches, file.name)
      progress(1, 1, 'Done')
      return [
        {
          file: strip,
          sourceName: file.name,
          sourceSize: file.size,
          width: 200 * swatches.length,
          height: 252,
          note: `${swatches.length} colours`,
        },
      ]
    })

  const [copied, setCopied] = useState<string>()
  const copySwatch = async (hex: string) => {
    if (await copyText(hex)) setCopied(hex)
  }
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(undefined), 1200)
    return () => clearTimeout(t)
  }, [copied])

  const workbench = file ? (
    <Panel
      label="C · Swatches"
      tone="deep"
      meta={
        swatches.length ? (
          <span className="text-local">{swatches.length} colours · click one to copy</span>
        ) : error ? (
          <span className="text-destructive">Unreadable</span>
        ) : (
          <span className="text-dim">Reading…</span>
        )
      }
    >
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {swatches.length > 0 && (
        <>
          <ul className="mt-3.5 grid grid-cols-3 gap-px border border-line-soft bg-line-soft sm:grid-cols-4 lg:grid-cols-6">
            {swatches.map((s, i) => (
              <li key={`${s.hex}-${i}`} className="bg-well">
                <button
                  type="button"
                  onClick={() => copySwatch(s.hex)}
                  aria-label={`Copy ${s.hex}`}
                  className="flex w-full flex-col text-left hover:opacity-90"
                >
                  <span
                    className="flex h-20 items-end p-2 readout text-[10px]"
                    style={{ background: s.hex, color: inkFor(s.rgb) }}
                  >
                    {copied === s.hex ? 'Copied' : formatShare(s.share)}
                  </span>
                  <span className="px-2 py-1.5 font-mono text-[12px] text-soft">{s.hex}</span>
                </button>
              </li>
            ))}
          </ul>
          {/* the share of the picture each colour covers, as one bar */}
          <div className="mt-3 flex h-2 w-full overflow-hidden border border-line-soft" aria-hidden>
            {swatches.map((s, i) => (
              <span
                key={`${s.hex}-${i}`}
                style={{ background: s.hex, width: `${s.share * 100}%` }}
              />
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="label">Copy all</span>
              <CopyButton value={text} label="the whole palette" className="readout text-[10px]">
                COPY {FORMATS.find((f) => f.value === format)?.label}
              </CopyButton>
            </div>
            <Segmented label="Copy format" value={format} onChange={setFormat} options={FORMATS} />
            <pre className="max-h-48 overflow-auto border border-line-soft bg-well p-3 font-mono text-[11.5px] leading-relaxed text-soft">
              {text}
            </pre>
          </div>
        </>
      )}
    </Panel>
  ) : undefined

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      workbench={workbench}
      runLabel="SAVE SWATCH STRIP"
      onRun={run}
      canRun={swatches.length > 0}
      footnote="Colours are worked out in this tab"
      settings={
        <>
          <Field label="Colours" aside={count}>
            <Slider
              min={3}
              max={12}
              step={1}
              value={[count]}
              onValueChange={([v]) => setCount(v)}
              aria-label="Number of colours"
            />
          </Field>
          <p className="font-sans text-[12px] leading-relaxed text-faint">
            Fewer colours give the broad mood of the picture; more pick out accents. Transparent
            areas are left out, and a flat picture may give fewer colours than asked for.
          </p>
        </>
      }
    />
  )
}
