import { useEffect, useMemo, useState } from 'react'
import { Field } from '@/components/console/Field'
import { Panel } from '@/components/console/Panel'
import { Segmented } from '@/components/console/Segmented'
import { ToolLayout } from '@/components/tool/ToolLayout'
import { useToolFiles } from '@/components/tool/useToolFiles'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useFileJob } from '@/lib/useFileJob'
import { peaks } from '@/ops/audio/edit'
import { waveformImage } from '@/ops/audio/ops'
import {
  bucketsFor,
  fitPeaks,
  waveformSvg,
  type WaveformImage,
  type WaveStyle,
} from '@/ops/audio/waveform'
import { AudioPreview } from '../audio-trim/AudioPreview'
import { useDecodedAudio } from '../audio-trim/useDecodedAudio'
import { meta } from './meta'

const clampSize = (value: string, fallback: number) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 16 ? Math.min(n, 8000) : fallback
}

function ColorField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  return (
    <Field label={label} htmlFor={id} aside={value}>
      <input
        id={id}
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full cursor-pointer border border-line bg-transparent disabled:opacity-40"
      />
    </Field>
  )
}

export default function AudioWaveformTool() {
  const files = useToolFiles(meta.accept, meta.multiple)
  const job = useFileJob()
  const file = files.list[0]
  const state = useDecodedAudio(file)

  const [style, setStyle] = useState<WaveStyle>('bars')
  const [format, setFormat] = useState<'png' | 'svg'>('png')
  const [width, setWidth] = useState('1200')
  const [height, setHeight] = useState('300')
  const [color, setColor] = useState('#4db8ff')
  const [background, setBackground] = useState('#04070d')
  const [transparent, setTransparent] = useState(false)
  const [bar, setBar] = useState(4)
  const [gap, setGap] = useState(2)

  const image = useMemo<WaveformImage>(
    () => ({
      width: clampSize(width, 1200),
      height: clampSize(height, 300),
      style,
      color,
      background: transparent ? null : background,
      bar,
      gap,
    }),
    [width, height, style, color, background, transparent, bar, gap],
  )

  // the preview is the SVG the run would write, so what you see is what you save
  const svg = useMemo(
    () =>
      state.pcm ? waveformSvg(fitPeaks(peaks(state.pcm, bucketsFor(image))), image) : undefined,
    [state.pcm, image],
  )
  const url = useMemo(
    () => (svg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : undefined),
    [svg],
  )
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  const run = () => job.run((progress) => waveformImage(file, image, format, progress))

  return (
    <ToolLayout
      meta={meta}
      files={files}
      job={job}
      compareSizes={false}
      runLabel={`SAVE ${format.toUpperCase()}`}
      onRun={run}
      canRun={Boolean(state.pcm)}
      intakeHint="One sound file: MP3, WAV, M4A, OGG or FLAC."
      footnote={`${image.width}×${image.height} px · ${format.toUpperCase()}`}
      outputLabel="E · Output"
      workbench={
        <>
          <AudioPreview file={file} state={state} />
          <Panel label="D · Picture" tone="deep">
            <div
              className="mt-3.5 flex min-h-24 items-center justify-center border border-line-soft p-3"
              // a checkerboard, so a transparent background reads as one
              style={{
                backgroundImage: 'repeating-conic-gradient(var(--well) 0 25%, var(--panel) 0 50%)',
                backgroundSize: '16px 16px',
              }}
            >
              {url ? (
                <img
                  src={url}
                  alt="Waveform picture as it will be saved"
                  className="max-h-[360px] max-w-full"
                />
              ) : (
                <p className="font-sans text-[12.5px] text-faint">
                  The picture appears here once a file is read.
                </p>
              )}
            </div>
          </Panel>
        </>
      }
      settings={
        <>
          <Field label="Style">
            <Segmented
              label="Waveform style"
              value={style}
              onChange={setStyle}
              options={[
                { value: 'bars', label: 'Bars' },
                { value: 'line', label: 'Line' },
              ]}
            />
          </Field>
          {style === 'bars' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Bar" aside={`${bar} px`}>
                <Slider
                  min={1}
                  max={20}
                  step={1}
                  value={[bar]}
                  onValueChange={([v]) => setBar(v)}
                  aria-label="Bar width"
                />
              </Field>
              <Field label="Gap" aside={`${gap} px`}>
                <Slider
                  min={0}
                  max={12}
                  step={1}
                  value={[gap]}
                  onValueChange={([v]) => setGap(v)}
                  aria-label="Gap between bars"
                />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Width" htmlFor="wave-w" aside="px">
              <Input
                id="wave-w"
                type="number"
                min={16}
                max={8000}
                value={width}
                onChange={(e) => setWidth(e.target.value)}
                className="h-9 text-sm"
              />
            </Field>
            <Field label="Height" htmlFor="wave-h" aside="px">
              <Input
                id="wave-h"
                type="number"
                min={16}
                max={8000}
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className="h-9 text-sm"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ColorField id="wave-color" label="Wave" value={color} onChange={setColor} />
            <ColorField
              id="wave-bg"
              label="Background"
              value={background}
              onChange={setBackground}
              disabled={transparent}
            />
          </div>
          <label className="flex items-center justify-between gap-3 font-sans text-[12.5px] text-soft">
            Transparent background
            <Switch checked={transparent} onCheckedChange={setTransparent} />
          </label>
          <Field label="File">
            <Segmented
              label="Image format"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'png', label: 'PNG' },
                { value: 'svg', label: 'SVG' },
              ]}
            />
            <p className="readout text-[10px] text-faint">
              {format === 'svg'
                ? 'Sharp at any size; for websites and print'
                : 'A plain picture that opens anywhere'}
            </p>
          </Field>
        </>
      }
    />
  )
}
