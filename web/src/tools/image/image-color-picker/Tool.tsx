import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-router'
import { Dropzone } from '@/components/console/Dropzone'
import { Panel } from '@/components/console/Panel'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToolFiles } from '@/hooks/useToolFiles'
import { formatBytes } from '@/lib/format'
import { useToolSeo } from '@/hooks/useToolSeo'
import { cn } from '@/lib/utils'
import { colorNotations, inkFor, type Rgb } from '@/ops/image/formats/colorFormats'
import { decodeImage, type Decoded } from '@/ops/image/engine/raster'
import { CopyButton } from '@/components/tool/CopyButton'
import { CutShortNotice } from '@/components/tool/CutShortNotice'
import { meta } from './meta'

/** Larger pictures are read from a copy this size: a 4032 px phone photo still comes in whole. */
const READ_SIDE = 4096
/** pixels across the loupe, odd so one sits in the middle */
const LOUPE_SPAN = 11
const LOUPE_ZOOM = 15
const HISTORY = 12

interface Pick {
  x: number
  y: number
  rgb: Rgb
  alpha: number
  hex: string
}

function sample(d: Decoded, x: number, y: number): Pick {
  const { data, width } = d.raster
  const i = (y * width + x) * 4
  const rgb: Rgb = [data[i], data[i + 1], data[i + 2]]
  return { x, y, rgb, alpha: data[i + 3], hex: colorNotations(rgb).hex }
}

function Loupe({ source, x, y }: { source: Decoded; x: number; y: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const { data, width, height } = source.raster
    const half = LOUPE_SPAN >> 1
    for (let j = 0; j < LOUPE_SPAN; j++) {
      for (let i = 0; i < LOUPE_SPAN; i++) {
        const sx = x - half + i
        const sy = y - half + j
        if (sx < 0 || sy < 0 || sx >= width || sy >= height) {
          // past the edge of the picture: a plain checker
          ctx.fillStyle = (i + j) % 2 ? '#2a2a2a' : '#1c1c1c'
        } else {
          const p = (sy * width + sx) * 4
          ctx.fillStyle = `rgba(${data[p]},${data[p + 1]},${data[p + 2]},${data[p + 3] / 255})`
          ctx.clearRect(i * LOUPE_ZOOM, j * LOUPE_ZOOM, LOUPE_ZOOM, LOUPE_ZOOM)
        }
        ctx.fillRect(i * LOUPE_ZOOM, j * LOUPE_ZOOM, LOUPE_ZOOM, LOUPE_ZOOM)
      }
    }
    // the pixel being read
    ctx.lineWidth = 2
    ctx.strokeStyle = '#000'
    ctx.strokeRect(half * LOUPE_ZOOM - 1, half * LOUPE_ZOOM - 1, LOUPE_ZOOM + 2, LOUPE_ZOOM + 2)
    ctx.strokeStyle = '#fff'
    ctx.strokeRect(half * LOUPE_ZOOM + 1, half * LOUPE_ZOOM + 1, LOUPE_ZOOM - 2, LOUPE_ZOOM - 2)
  }, [source, x, y])
  const side = LOUPE_SPAN * LOUPE_ZOOM
  return (
    <canvas
      ref={ref}
      width={side}
      height={side}
      className="block bg-[repeating-conic-gradient(#ccc_0_25%,#fff_0_50%)] bg-[length:12px_12px]"
      style={{ width: side, height: side, imageRendering: 'pixelated' }}
    />
  )
}

export default function ColorPickerTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const file = files.list[0]
  const about = useToolSeo(meta)?.about
  const canvas = useRef<HTMLCanvasElement>(null)

  const [decoded, setDecoded] = useState<{ file: File; value?: Decoded; error?: string }>()
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [pinned, setPinned] = useState<Pick | null>(null)
  const [history, setHistory] = useState<Pick[]>([])
  const [cmyk, setCmyk] = useState(false)

  useEffect(() => {
    if (!file) return
    let live = true
    decodeImage(file, READ_SIDE)
      .then((value) => live && setDecoded({ file, value }))
      .catch(
        () =>
          live &&
          setDecoded({
            file,
            error: `${file.name} could not be read as a picture. It may be damaged, or a format this browser cannot open.`,
          }),
      )
    return () => {
      live = false
    }
  }, [file])

  const source = decoded?.file === file ? decoded?.value : undefined
  const error = decoded?.file === file ? decoded?.error : undefined
  const reading = Boolean(file) && !source && !error

  // paint the picture once it is decoded
  useEffect(() => {
    const el = canvas.current
    if (!el || !source) return
    const { data, width, height } = source.raster
    el.width = width
    el.height = height
    el.getContext('2d')?.putImageData(
      new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height),
      0,
      0,
    )
  }, [source])

  const hover = source && cursor ? sample(source, cursor.x, cursor.y) : null

  /** Screen position to picture pixel: the canvas is shown scaled, so map through its box. */
  const toPixel = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!source) return null
    const box = e.currentTarget.getBoundingClientRect()
    const { width, height } = source.raster
    const x = Math.floor(((e.clientX - box.left) / box.width) * width)
    const y = Math.floor(((e.clientY - box.top) / box.height) * height)
    return {
      x: Math.min(width - 1, Math.max(0, x)),
      y: Math.min(height - 1, Math.max(0, y)),
    }
  }

  const pin = (p: Pick) => {
    setPinned(p)
    setHistory((h) => [p, ...h.filter((q) => q.hex !== p.hex)].slice(0, HISTORY))
  }

  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!source) return
    const { width, height } = source.raster
    const step = e.shiftKey ? 10 : 1
    const at = cursor ?? { x: width >> 1, y: height >> 1 }
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    if (moves[e.key]) {
      e.preventDefault()
      const [dx, dy] = moves[e.key]
      setCursor((prev) => {
        const from = prev ?? at
        return {
          x: Math.min(width - 1, Math.max(0, from.x + dx)),
          y: Math.min(height - 1, Math.max(0, from.y + dy)),
        }
      })
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setCursor(at)
      pin(sample(source, at.x, at.y))
    }
  }

  const close = () => {
    files.clear()
    setCursor(null)
  }

  const scaled = source && source.raster.width < source.sourceWidth
  const notations = pinned ? colorNotations(pinned.rgb) : null
  const rows = notations
    ? [
        { id: 'hex', label: 'HEX', value: notations.hex },
        { id: 'rgb', label: 'RGB', value: notations.rgb },
        { id: 'hsl', label: 'HSL', value: notations.hsl },
        ...(cmyk ? [{ id: 'cmyk', label: 'CMYK', value: notations.cmyk }] : []),
      ]
    : []

  // keep the loupe inside the picture: it sits up and to the right of the
  // cursor, and swaps sides near the right or top edge
  const loupeLeft = cursor && source ? cursor.x / source.raster.width > 0.6 : false
  const loupeBelow = cursor && source ? cursor.y / source.raster.height < 0.35 : false

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 border-l border-line pl-5">
        <Link to="/console" className="readout text-[10px] text-dim hover:text-foreground">
          ← All tools
        </Link>
        <span className="bg-primary px-[7px] py-1 text-[10px] leading-none font-semibold text-primary-foreground">
          {meta.code}
        </span>
        <h1 className="font-sans text-[26px] leading-tight font-medium tracking-[-0.025em] text-foreground">
          {meta.title}
        </h1>
        <p className="w-full font-sans text-sm text-soft">{meta.summary}</p>
        {about && (
          <p className="w-full max-w-[62ch] font-sans text-[12.5px] leading-relaxed text-faint">
            {about}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel
          label="A · Picture"
          meta={
            file ? (
              <button type="button" onClick={close} className="text-local hover:text-foreground">
                {file.name} · {formatBytes(file.size)} · close
              </button>
            ) : (
              <span className="text-dim">Nothing open</span>
            )
          }
        >
          {!file && (
            <Dropzone
              onFiles={files.add}
              accept={meta.accept}
              multiple={false}
              className="mt-3.5"
              hint="The picture is read in this tab only."
            />
          )}
          {files.rejected > 0 && !file && (
            <p className="mt-2 readout text-[10px] text-egress">That file is not a picture</p>
          )}

          <CutShortNotice files={files.files} />
          {error && <p className="mt-3 font-sans text-sm text-destructive">{error}</p>}
          {reading && <p className="mt-3 readout text-[11px] text-faint">Reading the picture…</p>}

          {source && (
            <>
              <div className="mt-3.5 flex justify-center border border-line-soft bg-[repeating-conic-gradient(#2a2a2a_0_25%,#1f1f1f_0_50%)] bg-[length:16px_16px] p-3">
                <div className="relative inline-block max-w-full">
                  <canvas
                    ref={canvas}
                    tabIndex={0}
                    role="img"
                    aria-label={`${file?.name}. Move with the arrow keys, Shift for bigger steps, Enter to pick the colour.`}
                    onPointerMove={(e) => setCursor(toPixel(e))}
                    onPointerLeave={() => setCursor(null)}
                    onPointerDown={(e) => {
                      const at = toPixel(e)
                      if (at) pin(sample(source, at.x, at.y))
                    }}
                    onKeyDown={onKey}
                    onBlur={() => setCursor(null)}
                    className="block h-auto max-h-[70vh] w-auto max-w-full cursor-crosshair touch-none outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                  {cursor && hover && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute z-10 border border-line bg-panel shadow-[0_10px_30px_rgba(0,0,0,.5)]"
                      style={{
                        left: `${((cursor.x + 0.5) / source.raster.width) * 100}%`,
                        top: `${((cursor.y + 0.5) / source.raster.height) * 100}%`,
                        width: LOUPE_SPAN * LOUPE_ZOOM + 2,
                        transform: `translate(${loupeLeft ? 'calc(-100% - 18px)' : '18px'}, ${loupeBelow ? '18px' : 'calc(-100% - 18px)'})`,
                      }}
                    >
                      <Loupe source={source} x={cursor.x} y={cursor.y} />
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <span
                          className="size-3.5 border border-line"
                          style={{ background: hover.hex }}
                        />
                        <span className="readout text-[11px] text-foreground">
                          {hover.alpha === 0 ? 'clear' : hover.hex}
                        </span>
                        <span className="readout ml-auto text-[10px] text-dim">
                          {hover.x},{hover.y}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-2 font-sans text-[12px] leading-relaxed text-faint">
                Hover to look, click to pick. On a keyboard, focus the picture and use the arrow
                keys, then Enter.
                {scaled &&
                  ` This picture is ${source.sourceWidth}×${source.sourceHeight}, so it is read from a ${source.raster.width}×${source.raster.height} copy; each pixel here blends about ${Math.round((source.sourceWidth / source.raster.width) ** 2)} of the original's.`}
              </p>
            </>
          )}
        </Panel>

        <Panel label="B · Colour" className="flex flex-col gap-4 self-stretch">
          {!pinned && (
            <p className="mt-3.5 font-sans text-[12.5px] text-faint">
              {source ? 'Click the picture to pick a colour.' : 'Open a picture to start.'}
            </p>
          )}

          {pinned && notations && (
            <div className="mt-3.5 flex flex-col gap-3">
              <div
                className="flex h-24 items-end justify-between border border-line p-3"
                style={{ background: pinned.hex, color: inkFor(pinned.rgb) }}
              >
                <span className="font-mono text-lg font-medium">{pinned.hex}</span>
                <span className="readout text-[10px]">
                  x {pinned.x} · y {pinned.y}
                </span>
              </div>
              <div className="flex flex-col gap-px border border-line-soft bg-line-soft">
                {rows.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 bg-well px-3 py-1.5">
                    <span className="readout w-12 shrink-0 text-[10px] text-faint">{r.label}</span>
                    <code className="min-w-0 flex-1 font-mono text-[12px] break-all text-soft">
                      {r.value}
                    </code>
                    <CopyButton value={r.value} label={r.label} />
                  </div>
                ))}
              </div>
              {pinned.alpha < 255 && (
                <p className="readout text-[10px] text-egress normal-case">
                  {pinned.alpha === 0
                    ? 'This pixel is fully transparent, so it shows no colour at all; the values above are what the file stores underneath.'
                    : `This pixel is ${Math.round((pinned.alpha / 255) * 100)}% opaque; the values above are its colour without the transparency.`}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="picker-cmyk" className="label">
              Show CMYK
            </Label>
            <Switch id="picker-cmyk" checked={cmyk} onCheckedChange={setCmyk} />
          </div>
          {cmyk && (
            <p className="-mt-2 font-sans text-[12px] leading-relaxed text-faint">
              A straight conversion from screen colour. A printer working through its own profile
              will land somewhere near, not exactly here.
            </p>
          )}

          {history.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <span className="label">Recent</span>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setHistory([])}
                  className="text-faint"
                >
                  CLEAR
                </Button>
              </div>
              <ul className="grid grid-cols-2 gap-px border border-line-soft bg-line-soft">
                {history.map((p) => (
                  <li key={p.hex} className="flex items-center gap-2 bg-well px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setPinned(p)}
                      aria-label={`Show ${p.hex} again`}
                      className={cn(
                        'size-5 shrink-0 border border-line',
                        pinned?.hex === p.hex && 'ring-1 ring-primary',
                      )}
                      style={{ background: p.hex }}
                    />
                    <code className="flex-1 font-mono text-[11.5px] text-soft">{p.hex}</code>
                    <CopyButton value={p.hex} label={p.hex} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
